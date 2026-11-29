# Capture before pointer input

1. Call {{screenshotTool}} with {{captureFrame}}, the saved connection ID, and
   the authorized session ID to capture the user-selected monitor or window.
2. Inspect the image and session/frame geometry. `logicalGeometry:null` means
   no pointer mapping. Keep `streamId` and `frameId` with the latest image.
3. Obtain control authorization before input; capture alone never grants it.
   Recapture after resize, rotation, hotplug, session closure, or disconnection:
   previous coordinates no longer apply.
