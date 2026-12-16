FRIDA CONTROL PANEL - AUTO HOOK PATCH

This archive contains the patched frontend files and the original supplied backend.
The backend was not modified.

Project layout expected by app_.py:
  backend/app_.py
  frontend/index.html
  frontend/app.js
  frontend/style.css
  scripts/          (created automatically)
  logs/             (created automatically)

Run in Termux from the project root (the folder containing backend/ and frontend/):
  python backend/app_.py

Then open on the Android device:
  http://127.0.0.1:8080

Put your authorized Frida JavaScript files in the project-root scripts/ folder.
The backend starts Auto Hook spawn detection when armed. Launch the target app
AFTER arming. Processes already running before arming are not captured by this
new-spawn workflow. Use only on apps/devices you own or are authorized to test.

Validation performed for this patch:
  - Node.js syntax check for frontend/app.js
  - Python bytecode compile check for backend/app_.py
  - HTML parser check and duplicate/missing element-ID check
  - Frontend API route/method contract inspection

No live Frida device/session test was performed in this environment.
