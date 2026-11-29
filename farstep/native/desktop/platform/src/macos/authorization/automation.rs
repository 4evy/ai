use std::borrow::Cow;
use std::thread;

use objc2::MainThreadMarker;
use objc2::rc::autoreleasepool;
use objc2_app_kit::{NSAlertSecondButtonReturn, NSApplication, NSEventMask, NSRunningApplication};
use objc2_core_services::{
    AEDeterminePermissionToAutomateTarget, errAEEventNotPermitted,
    errAEEventWouldRequireUserConsent, typeWildCard,
};
use objc2_foundation::{NSAppleEventDescriptor, NSDate, NSDefaultRunLoopMode, NSString};

use super::{ask_text, choice};

fn permission_status(mtm: MainThreadMarker, bundle_id: &str) -> Cow<'static, str> {
    let status = thread::scope(|scope| {
        let worker = thread::Builder::new().spawn_scoped(scope, || {
            autoreleasepool(|_| {
                let target = NSAppleEventDescriptor::descriptorWithBundleIdentifier(
                    &NSString::from_str(bundle_id),
                );
                // SAFETY: target owns the address descriptor for the duration
                // of the call
                unsafe {
                    AEDeterminePermissionToAutomateTarget(
                        target.aeDesc(),
                        typeWildCard,
                        typeWildCard,
                        true,
                    )
                }
            })
        })?;
        // The system consent dialog can wait indefinitely; keep AppKit
        // responsive
        let app = NSApplication::sharedApplication(mtm);
        // SAFETY: Foundation exports this immutable run-loop mode on macOS
        let mode = unsafe { NSDefaultRunLoopMode };
        while !worker.is_finished() {
            autoreleasepool(|_| {
                let deadline = NSDate::dateWithTimeIntervalSinceNow(0.2);
                if let Some(event) = app.nextEventMatchingMask_untilDate_inMode_dequeue(
                    NSEventMask::Any,
                    Some(&deadline),
                    mode,
                    true,
                ) {
                    app.sendEvent(&event);
                }
            });
        }
        worker
            .join()
            .map_err(|_| std::io::Error::other("The permission check stopped"))
    });
    match status {
        Ok(0) => "macOS permits Farstep to send Apple events to this app. No event was sent.",
        Ok(status) if status == errAEEventNotPermitted => {
            "macOS did not allow Automation for this app. Review System Settings → Privacy & \
             Security → Automation."
        }
        Ok(status) if status == errAEEventWouldRequireUserConsent => {
            "macOS still requires consent for this app."
        }
        Ok(-600) => "The app is no longer running. No permission was confirmed.",
        Ok(-4 | -1708) => "This request is not supported. No permission was confirmed.",
        Ok(code) => return format!("Could not determine permission (OSStatus {code}).").into(),
        Err(error) => return format!("Could not determine permission: {error}.").into(),
    }
    .into()
}

fn review(mtm: MainThreadMarker, bundle_id: &str) -> Cow<'static, str> {
    if bundle_id.is_empty() {
        return "No app was named. No permission was requested.".into();
    }
    let identifier = NSString::from_str(bundle_id);
    let running = NSRunningApplication::runningApplicationsWithBundleIdentifier(&identifier);
    let Some(target) = running.firstObject() else {
        return "No running app matches that bundle identifier. Farstep did not launch an app or \
                request permission."
            .into();
    };
    if target == NSRunningApplication::currentApplication() {
        return "Choose another app. Farstep does not need Automation permission for itself."
            .into();
    }
    let name = target.localizedName().unwrap_or(identifier);
    if choice(
        mtm,
        "Request Automation permission?",
        &format!(
            "Sender: Farstep\nReceiver: {name} ({bundle_id})\n\nThis asks whether Farstep may \
             send any Apple event to this app. If allowed, Farstep could read or change data and \
             run commands the app supports. Setup only requests permission; it sends no event. \
             macOS may use an existing decision."
        ),
        &["Skip", "Request Access"],
    ) != NSAlertSecondButtonReturn
    {
        return "Skipped. Farstep did not request permission for this app.".into();
    }
    permission_status(mtm, bundle_id)
}

pub(super) fn request(mtm: MainThreadMarker) {
    while let Some(input) = ask_text(
        mtm,
        "Choose an app for Automation",
        "Enter the bundle identifier of one running app. You’ll review the target and scope \
         before Farstep asks macOS for permission.",
        "Bundle identifier (e.g. com.apple.finder)",
        "Review App",
    ) {
        let bundle_id = input.trim();
        let result = review(mtm, bundle_id);
        if choice(
            mtm,
            "Automation result",
            &format!("{bundle_id}\n{result}"),
            &["Done", "Choose Another App"],
        ) != NSAlertSecondButtonReturn
        {
            break;
        }
    }
}
