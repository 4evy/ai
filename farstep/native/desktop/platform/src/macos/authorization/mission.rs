use axuielement::process_trust;
use core_foundation::base::{Boolean, TCFType};
use core_foundation::boolean::CFBoolean;
use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
use core_foundation::string::{CFString, CFStringRef};
use dlopen2::wrapper::{Container, WrapperApi};
use farstep_protocol::{Failure, Result};
use objc2::MainThreadMarker;
use objc2_app_kit::NSAlertSecondButtonReturn;

use super::{PROTECTION_OVERRIDE, choice, control_setting};

pub(crate) const WINDOW_MANAGER: &str = "com.apple.WindowManager";

// The AX wrapper only exposes process-wide trust. Resolve the 27.3 key at
// runtime so the same executable still loads on older systems
#[derive(WrapperApi)]
struct ScopedTrust {
    #[dlopen2_name = "AXIsProcessTrustedWithOptions"]
    check: unsafe extern "C" fn(options: CFDictionaryRef) -> Boolean,
    #[dlopen2_name = "kAXTrustedCheckOptionTargetBundleIdentifier"]
    target: &'static CFStringRef,
    #[dlopen2_name = "kAXTrustedCheckOptionPrompt"]
    prompt: &'static CFStringRef,
}

fn scoped_trust(prompt: bool) -> Result<bool> {
    // SAFETY: ApplicationServices exports the above function and immutable
    // CFString keys. The container keeps the framework loaded through the call
    let api = unsafe {
        Container::<ScopedTrust>::load(
            "/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices",
        )
    }
    .map_err(|error| {
        Failure::new(
            "prerequisite",
            format!("Cannot check Farstep’s access to WindowManager: {error}"),
        )
    })?;
    // SAFETY: Both constants are borrowed, non-null CFString references
    let (target, ask) = unsafe {
        (
            CFString::wrap_under_get_rule(*api.target()),
            CFString::wrap_under_get_rule(*api.prompt()),
        )
    };
    let options = CFDictionary::from_CFType_pairs(&[
        (target, CFString::new(WINDOW_MANAGER).into_CFType()),
        (ask, CFBoolean::from(prompt).into_CFType()),
    ]);
    // SAFETY: The dictionary retains both typed values for the synchronous
    // check. Any prompt is asynchronous and does not change this result
    Ok(unsafe { api.check(options.as_concrete_TypeRef()) } != 0)
}

pub(crate) fn denied() -> Failure {
    let setting = control_setting();
    Failure::new(
        "permission-denied",
        if setting == PROTECTION_OVERRIDE {
            format!(
                "To manage Spaces, review Farstep in Privacy & Security > {setting} and allow \
                 WindowManager ({WINDOW_MANAGER}) for Mission Control. Respond to any Ask First \
                 prompt on the Mac before retrying."
            )
        } else {
            format!("To manage Spaces, allow Farstep in Privacy & Security > {setting}")
        },
    )
}

pub(crate) fn check() -> Result<()> {
    let granted = if control_setting() == PROTECTION_OVERRIDE {
        scoped_trust(false)?
    } else {
        process_trust::is_process_trusted()
    };
    if granted { Ok(()) } else { Err(denied()) }
}

pub(super) fn request(mtm: MainThreadMarker) -> Result<()> {
    if control_setting() == PROTECTION_OVERRIDE
        && !scoped_trust(false)?
        && choice(
            mtm,
            "Manage Spaces for isolated workspaces?",
            "Farstep uses Mission Control to add and remove Spaces. This asks for control of \
             WindowManager only. Skip if you just want to capture the screen or send input.",
            &["Skip", "Request WindowManager Access"],
        ) == NSAlertSecondButtonReturn
    {
        scoped_trust(true)?;
    }
    Ok(())
}
