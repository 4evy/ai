use std::collections::HashSet;
use std::time::Duration;

use apple_cf::cg::Display as CGDisplay;
use axuielement::{AXError, AXUIElement};
use backon::BlockingRetryable;
use farstep_protocol::Result;
use objc2_app_kit::NSRunningApplication;
use objc2_foundation::{NSProcessInfo, NSString};

use super::super::prerequisite;
use super::SPACE_WAIT;
use super::api::{empty, topology};
use super::model::{CreatedSpace, Display, OwnedSpace, Removal};
use crate::macos::authorization::mission as access;

const WINDOW_MANAGER_MAJOR_VERSION: isize = 27;
const MISSION_ROOT_DEPTH: usize = 2;
const SPACE_CONTROL_DEPTH: usize = 3;
const MISSION_CONTROL_ANIMATION: Duration = Duration::from_millis(500);

// Missing attributes are normal while Mission Control animates. A denied AX
// request is final, even when the most recent trust check succeeded
fn attribute<T: Default>(value: std::result::Result<T, AXError>) -> Result<T> {
    match value {
        Ok(value) => Ok(value),
        Err(AXError::APIDisabled) => Err(access::denied()),
        Err(_) => Ok(T::default()),
    }
}

fn find(element: &AXUIElement, identifier: &str, depth: usize) -> Result<Option<AXUIElement>> {
    if attribute(element.string_attribute("AXIdentifier"))?.as_deref() == Some(identifier) {
        return Ok(Some(element.clone()));
    }
    if depth > 0 {
        for child in attribute(element.children())? {
            if let Some(found) = find(&child, identifier, depth - 1)? {
                return Ok(Some(found));
            }
        }
    }
    Ok(None)
}

fn new_mission_control() -> bool {
    NSProcessInfo::processInfo()
        .operatingSystemVersion()
        .majorVersion
        >= WINDOW_MANAGER_MAJOR_VERSION
}

fn application() -> Result<AXUIElement> {
    let bundle = if new_mission_control() {
        access::WINDOW_MANAGER
    } else {
        "com.apple.dock"
    };
    let running =
        NSRunningApplication::runningApplicationsWithBundleIdentifier(&NSString::from_str(bundle));
    let application = running
        .firstObject()
        .ok_or_else(|| prerequisite("Mission Control application is not running"))?;
    AXUIElement::from_pid(application.processIdentifier())
        .ok_or_else(|| prerequisite("Cannot inspect Mission Control through Accessibility"))
}

fn mission_root(application: &AXUIElement) -> Result<Option<AXUIElement>> {
    if new_mission_control() {
        Ok(find(application, "mc.display", MISSION_ROOT_DEPTH)?.map(|_| application.clone()))
    } else {
        find(application, "mc", MISSION_ROOT_DEPTH)
    }
}

pub(super) fn wait_for<T>(mut inspect: impl FnMut() -> Result<Option<T>>) -> Result<Option<T>> {
    // Only absence retries; an inspection failure is already a final result
    (|| inspect().transpose().ok_or(()))
        .retry(SPACE_WAIT)
        .call()
        .ok()
        .transpose()
}

fn toggle() -> bool {
    std::process::Command::new("/usr/bin/open")
        .args(["-g", "/System/Applications/Mission Control.app"])
        .status()
        .is_ok_and(|status| status.success())
}

struct MissionControl {
    application: AXUIElement,
}

impl MissionControl {
    fn open() -> Result<(Self, AXUIElement)> {
        access::check()?;
        let application = application()?;
        if mission_root(&application)?.is_some() {
            return Err(prerequisite(
                "Close Mission Control before launching an isolated workspace",
            ));
        }
        let guard = Self { application };
        if !toggle() {
            return Err(prerequisite(
                "Cannot open Mission Control through Accessibility",
            ));
        }
        let root = wait_for(|| {
            let Some(root) = mission_root(&guard.application)? else {
                return Ok(None);
            };
            Ok(find(&root, "mc.spaces", SPACE_CONTROL_DEPTH)?.map(|_| root))
        })?
        .ok_or_else(|| prerequisite("Cannot open Mission Control through Accessibility"))?;
        Ok((guard, root))
    }

    fn close(&self) -> bool {
        match mission_root(&self.application) {
            Ok(None) => return true,
            Err(_) => return false,
            Ok(Some(_)) => {}
        }
        if !toggle() {
            return false;
        }
        wait_for(|| Ok(mission_root(&self.application)?.is_none().then_some(())))
            .is_ok_and(|ready| ready.is_some())
    }
}

impl Drop for MissionControl {
    fn drop(&mut self) {
        self.close();
    }
}

fn display_element(root: &AXUIElement, identifier: &str) -> Result<AXUIElement> {
    for element in attribute(root.children())? {
        if attribute(element.string_attribute("AXIdentifier"))?.as_deref() != Some("mc.display") {
            continue;
        }
        let mut display = attribute(element.i64_attribute("AXDisplayID"))?.unwrap_or(0) as u32;
        if display == 0 {
            let (Some(origin), Some(dimensions)) = (
                attribute(element.point_attribute("AXPosition"))?,
                attribute(element.size_attribute("AXSize"))?,
            ) else {
                continue;
            };
            let Some(candidate) = CGDisplay::active().into_iter().find(|display| {
                let bounds = display.bounds();
                bounds.origin.x == origin.x
                    && bounds.origin.y == origin.y
                    && bounds.size.width == dimensions.width
                    && bounds.size.height == dimensions.height
            }) else {
                continue;
            };
            display = candidate.id();
        }
        let Some(uuid) = CGDisplay::new(display).uuid() else {
            continue;
        };
        if identifier == "Main"
            || uuid::Uuid::from_bytes(uuid.bytes())
                .as_hyphenated()
                .encode_upper(&mut uuid::Uuid::encode_buffer())
                == identifier
        {
            return Ok(element);
        }
    }
    Err(prerequisite("Cannot find the Mission Control display"))
}

pub(super) fn create() -> Result<CreatedSpace> {
    let before = topology()?;
    let display = before
        .first()
        .ok_or_else(|| prerequisite("No managed display is available"))?;
    let existing: HashSet<_> = before
        .iter()
        .flat_map(|display| &display.spaces)
        .map(|space| space.id)
        .collect();
    let (mission, root) = MissionControl::open()?;
    let screen = display_element(&root, &display.identifier)?;
    let button = find(&screen, "mc.spaces.add", SPACE_CONTROL_DEPTH)?
        .ok_or_else(|| prerequisite("Cannot find the add Space control"))?;
    button
        .perform_action("AXPress")
        .map_err(|error| match error {
            AXError::APIDisabled => access::denied(),
            _ => prerequisite("Cannot create a Space through Accessibility"),
        })?;
    let space = wait_for(|| {
        let latest = topology()?;
        let mut added = latest.iter().flat_map(|display| {
            display
                .spaces
                .iter()
                .filter(|space| !existing.contains(&space.id))
                .map(|space| OwnedSpace {
                    id: space.id,
                    uuid: space.uuid.clone(),
                    display: display.identifier.clone(),
                })
        });
        let space = added.next();
        if added.next().is_some() {
            return Err(prerequisite("Concurrent Space creation is ambiguous"));
        }
        Ok(space)
    })?
    .ok_or_else(|| prerequisite("Created Space did not appear in the managed topology"))?;
    Ok(CreatedSpace {
        space,
        mission_control_closed: mission.close(),
    })
}

fn locate(owned: &OwnedSpace) -> Result<Option<(Display, usize)>> {
    for display in topology()? {
        if let Some(index) = display.spaces.iter().position(|space| space.id == owned.id) {
            if display.spaces[index].uuid != owned.uuid || display.identifier != owned.display {
                return Err(prerequisite("Owned Space identity changed"));
            }
            return Ok(Some((display, index)));
        }
    }
    Ok(None)
}

pub(super) fn remove(owned: &OwnedSpace) -> Result<Removal> {
    let Some((display, index)) = locate(owned)? else {
        return Ok(Removal::Removed);
    };
    if display.current_space.id == owned.id {
        return Ok(Removal::Active);
    }
    if !empty(owned.id)? {
        return Ok(Removal::Occupied);
    }
    let (mission, root) = match MissionControl::open() {
        Ok(opened) => opened,
        Err(error) if error.code == "permission-denied" => return Err(error),
        Err(_) => return Ok(Removal::Unavailable),
    };
    let screen = display_element(&root, &owned.display)?;
    let list = find(&screen, "mc.spaces.list", SPACE_CONTROL_DEPTH)?
        .ok_or_else(|| prerequisite("Cannot find the owned Space thumbnail"))?;
    // Thumbnail actions become available after the Mission Control animation,
    // even though the AX controls are already present
    std::thread::sleep(MISSION_CONTROL_ANIMATION);
    let buttons = attribute(list.children())?;
    let Some((latest, latest_index)) = locate(owned)? else {
        return Ok(Removal::Removed);
    };
    if latest.current_space.id == owned.id {
        return Ok(Removal::Active);
    }
    if !empty(owned.id)? {
        return Ok(Removal::Occupied);
    }
    if latest_index != index {
        return Ok(Removal::Unavailable);
    }
    let removed = match buttons
        .get(index)
        .map(|button| button.perform_action("AXRemoveDesktop"))
    {
        Some(Ok(())) => true,
        Some(Err(AXError::APIDisabled)) => return Err(access::denied()),
        _ => false,
    };
    mission.close();
    let removed = removed && wait_for(|| Ok(locate(owned)?.is_none().then_some(())))?.is_some();
    Ok(if removed {
        Removal::Removed
    } else {
        Removal::Unavailable
    })
}
