mod automation;
mod files;
pub(crate) mod mission;
mod network;

use axuielement::process_trust;
use core_graphics::access::ScreenCaptureAccess;
use farstep_protocol::{Failure, Result};
use objc2::MainThreadMarker;
use objc2::rc::Retained;
use objc2_app_kit::{
    NSAlert, NSAlertFirstButtonReturn, NSAlertSecondButtonReturn, NSApplication, NSModalResponse,
    NSTextField,
};
use objc2_core_graphics::{
    CGPreflightListenEventAccess, CGPreflightPostEventAccess, CGRequestListenEventAccess,
    CGRequestPostEventAccess,
};
use objc2_foundation::{NSProcessInfo, NSSize, NSString};

use crate::native::failure;

pub fn capture_granted() -> bool {
    ScreenCaptureAccess.preflight()
}

// Enigo checks AX trust on startup, then posts Quartz HID events. Neither
// process-wide check establishes delivery to a particular app
fn input_access(prompt: bool) -> bool {
    (CGPreflightPostEventAccess() || (prompt && CGRequestPostEventAccess()))
        && (process_trust::is_process_trusted()
            || (prompt && process_trust::is_process_trusted_with_prompt()))
}

pub fn input_granted() -> bool {
    input_access(false)
}

pub fn capture_denied() -> Failure {
    Failure::new(
        "permission-denied",
        "Allow Farstep in Privacy & Security > Screen & System Audio Recording, then retry",
    )
}

pub fn input_denied() -> Failure {
    let setting = control_setting();
    let scope = if setting == PROTECTION_OVERRIDE {
        " Select Farstep and choose the intended app. Respond to any Ask First prompt on the Mac. \
         Accessibility is a separate setting."
    } else {
        ""
    };
    Failure::new(
        "permission-denied",
        format!(
            "Input needs accessibility API trust and event posting. Review Farstep in Privacy & \
             Security > {setting}.{scope} Authorize a new control session before sending input."
        ),
    )
}

pub fn authorize(control: bool) -> Result<()> {
    if !(capture_granted() || ScreenCaptureAccess.request()) {
        return Err(capture_denied());
    }
    if control && !input_access(true) {
        return Err(input_denied());
    }
    Ok(())
}

const PROTECTION_OVERRIDE: &str = "System & App Protection Override";

fn control_setting() -> &'static str {
    let version = NSProcessInfo::processInfo().operatingSystemVersion();
    match (version.majorVersion, version.minorVersion) {
        (..27, _) => "Accessibility",
        (27, ..3) => "Device Control and Data Access",
        _ => PROTECTION_OVERRIDE,
    }
}

fn alert(mtm: MainThreadMarker, title: &str, text: &str, buttons: &[&str]) -> Retained<NSAlert> {
    let alert = NSAlert::new(mtm);
    alert.setMessageText(&NSString::from_str(title));
    alert.setInformativeText(&NSString::from_str(text));
    for title in buttons {
        alert.addButtonWithTitle(&NSString::from_str(title));
    }
    alert
}

fn ask_text(
    mtm: MainThreadMarker,
    title: &str,
    text: &str,
    placeholder: &str,
    action: &str,
) -> Option<String> {
    let alert = alert(mtm, title, text, &[action, "Skip"]);
    let field = NSTextField::textFieldWithString(&NSString::new(), mtm);
    field.setPlaceholderString(Some(&NSString::from_str(placeholder)));
    field.setFrameSize(NSSize::new(300., 24.));
    alert.setAccessoryView(Some(&field));
    (alert.runModal() == NSAlertFirstButtonReturn).then(|| field.stringValue().to_string())
}

fn choice(mtm: MainThreadMarker, title: &str, text: &str, buttons: &[&str]) -> NSModalResponse {
    alert(mtm, title, text, buttons).runModal()
}

fn request_desktop(mtm: MainThreadMarker) {
    if !capture_granted()
        && choice(
            mtm,
            "Request screen recording?",
            "Farstep needs screen images for screenshots and control sessions. This can expose \
             private information in visible windows. It does not grant input.",
            &["Skip", "Request Screen Recording"],
        ) == NSAlertSecondButtonReturn
    {
        ScreenCaptureAccess.request();
    }
    if !input_granted()
        && choice(
            mtm,
            "Request app control?",
            &format!(
                "Farstep needs accessibility API trust and event posting to send clicks and \
                 keystrokes. macOS may direct you to Privacy & Security → {}. Choose only the \
                 apps you need if offered. Input Monitoring is not required.",
                control_setting()
            ),
            &["Skip", "Request App Control"],
        ) == NSAlertSecondButtonReturn
    {
        input_access(true);
    }
    if let Err(error) = mission::request(mtm) {
        choice(
            mtm,
            "Cannot check Space access",
            &error.message,
            &["Continue"],
        );
    }
    if !CGPreflightListenEventAccess()
        && choice(
            mtm,
            "Request optional Input Monitoring?",
            "This lets Farstep observe keyboard and pointer events, including sensitive input in \
             other apps. Skip this for screenshots, clicks, typing and isolated workspaces.",
            &["Skip", "Request Input Monitoring"],
        ) == NSAlertSecondButtonReturn
    {
        CGRequestListenEventAccess();
    }
}

pub fn permissions() -> Result<()> {
    let mtm =
        MainThreadMarker::new().ok_or_else(|| failure("Permission setup needs the GUI thread"))?;
    let app = NSApplication::sharedApplication(mtm);
    app.finishLaunching();
    app.activate();
    let response = choice(
        mtm,
        "Choose Farstep’s access",
        "Set up screen capture and input, protected folders and mounted volumes, automation of \
         apps you choose, and connections to your local network. Each step explains the operation \
         first. You can skip any step or decline any macOS prompt.\n\nReview Settings Only does \
         not make any requests.",
        &["Set Up Access", "Review Settings Only", "Cancel"],
    );
    let request = response == NSAlertFirstButtonReturn;
    if !request && response != NSAlertSecondButtonReturn {
        return Ok(());
    }
    if request {
        request_desktop(mtm);
        files::request(mtm);
        automation::request(mtm);
        network::request(mtm);
    }
    let control = control_setting();
    let scope = if control == PROTECTION_OVERRIDE {
        "Accessibility is a separate setting. Choose Folder or Choose Apps limits access. For each \
         app, choose Ask First or At Any Time. Approve requests on the Mac as needed. Include \
         WindowManager only to manage Spaces. Existing grants remain in effect. A successful \
         preflight does not confirm access to every app or folder."
    } else {
        "Enable only the categories you need. If Farstep is missing, use the add button to select \
         Farstep.app in your home Applications folder."
    };
    let guidance = format!(
        "In System Settings → Privacy & Security, select Farstep in Full Disk Access for \
         protected files, or in {control} for app control. {scope}\n\nTo change a previous \
         decision, select the requester in Screen & System Audio Recording, Input Monitoring, \
         Files & Folders, Automation, or Local Network. For another app’s protected container on \
         macOS 27, use Files & Folders. Use App Management only for jobs that modify other apps, \
         or Developer Tools to run software outside system policy.\n\nBroad grants can expose \
         messages and browser data to your agent. You can revoke them here. Relaunch Farstep if \
         macOS asks, then retry the intended operation."
    );
    println!(
        "{}",
        serde_json::json!({
            "screenRecording": capture_granted(),
            "accessibility": process_trust::is_process_trusted(),
            "inputMonitoring": CGPreflightListenEventAccess(),
            "eventPosting": CGPreflightPostEventAccess(),
            "fullDiskAccess": "Review manually in Privacy & Security > Full Disk Access",
            "appControl": control,
            "automation": "macOS can ask separately for each Apple event target on first use"
        })
    );
    if choice(
        mtm,
        "Review optional access",
        &guidance,
        &["Open Privacy & Security", "Done"],
    ) != NSAlertFirstButtonReturn
    {
        return Ok(());
    }
    let opened = std::process::Command::new("/usr/bin/open")
        .arg("x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension")
        .status();
    if !opened.is_ok_and(|status| status.success()) {
        choice(mtm, "Open System Settings manually", &guidance, &["Done"]);
        return Err(failure("Could not open Privacy & Security"));
    }
    Ok(())
}
