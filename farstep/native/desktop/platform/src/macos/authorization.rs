mod automation;
mod files;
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

pub fn input_granted() -> bool {
    process_trust::is_process_trusted()
}

fn request_input() -> bool {
    process_trust::is_process_trusted_with_prompt()
}

fn request_capture() -> bool {
    ScreenCaptureAccess.request()
}

pub fn authorize(control: bool) -> Result<()> {
    if !(capture_granted() || request_capture()) {
        return Err(Failure::new(
            "permission-denied",
            "Allow Farstep in Privacy & Security > Screen & System Audio Recording, then retry",
        ));
    }
    if control && !(input_granted() || request_input()) {
        return Err(Failure::new(
            "permission-denied",
            format!(
                "Review Farstep in Privacy & Security > {}, then retry",
                control_setting()
            ),
        ));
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
    let desktop = request
        && choice(
            mtm,
            "Request desktop permissions?",
            "Screen recording lets Farstep see windows. Accessibility and event posting let it \
             send clicks and keystrokes. Input Monitoring lets it observe keyboard and pointer \
             events. macOS manages each decision; it may open Settings instead of asking again.",
            &["Request Desktop Permissions", "Skip"],
        ) == NSAlertFirstButtonReturn;
    let capture = capture_granted() || (desktop && request_capture());
    let input = input_granted() || (desktop && request_input());
    let monitoring = CGPreflightListenEventAccess() || (desktop && CGRequestListenEventAccess());
    let posting = CGPreflightPostEventAccess() || (desktop && CGRequestPostEventAccess());
    if request {
        files::request(mtm);
        automation::request(mtm);
        network::request(mtm);
    }
    let control = control_setting();
    let scope = if control == PROTECTION_OVERRIDE {
        "Choose Folder or Choose Apps limits access. For each app, choose Ask First or At Any \
         Time. For unrestricted access to either category, macOS may offer Bypass System \
         Protections. Review each warning and authenticate in Settings only if you intend this."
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
            "screenRecording": capture,
            "accessibility": input,
            "inputMonitoring": monitoring,
            "eventPosting": posting,
            "fullDiskAccess": "Review manually in Privacy & Security > Full Disk Access",
            "appControl": control,
            "automation": "macOS can ask separately for each Apple event target on first use"
        })
    );
    let response = choice(
        mtm,
        "Review optional access",
        &guidance,
        &["Open Full Disk Access", "Open Privacy & Security", "Done"],
    );
    let url = if response == NSAlertFirstButtonReturn {
        "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"
    } else if response == NSAlertSecondButtonReturn {
        "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension"
    } else {
        return Ok(());
    };
    let opened = std::process::Command::new("/usr/bin/open")
        .arg(url)
        .status();
    if !opened.is_ok_and(|status| status.success()) {
        choice(mtm, "Open System Settings manually", &guidance, &["Done"]);
        return Err(failure("Could not open Privacy & Security"));
    }
    Ok(())
}
