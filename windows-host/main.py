import faulthandler
import os
import sys
import threading
import traceback
from pathlib import Path

from config import ConfigManager, get_base_dir

_LOG_PATH = get_base_dir() / "velvetdesk.log"
try:
    _log_file = open(_LOG_PATH, "a", encoding="utf-8", buffering=1)
    faulthandler.enable(file=_log_file, all_threads=True)
except Exception:
    _log_file = None

if sys.stdout is None:
    sys.stdout = _log_file if _log_file is not None else open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = _log_file if _log_file is not None else open(os.devnull, "w", encoding="utf-8")


def _excepthook(exc_type, exc_val, exc_tb) -> None:
    if _log_file is not None:
        try:
            traceback.print_exception(exc_type, exc_val, exc_tb, file=_log_file)
            _log_file.flush()
        except Exception:
            pass


sys.excepthook = _excepthook
threading.excepthook = lambda args: _excepthook(args.exc_type, args.exc_value, args.exc_traceback)

import uvicorn
from PyQt6.QtCore import QObject, pyqtSignal
from PyQt6.QtWidgets import QApplication

from desktop_console import VelvetDesktopConsole
from server import VelvetHostEngine
from splash_window import VelvetSplashWindow
from tray import VelvetTray


class QtBridge(QObject):
    show_qr_signal = pyqtSignal()
    quit_signal = pyqtSignal()
    clients_changed_signal = pyqtSignal(int)
    mobile_status_signal = pyqtSignal()


def main() -> int:
    qt_app = QApplication(sys.argv)
    qt_app.setQuitOnLastWindowClosed(False)

    cfg = ConfigManager()
    bridge = QtBridge()

    engine = VelvetHostEngine(
        cfg=cfg,
        on_clients_changed=lambda count: bridge.clients_changed_signal.emit(count),
        on_mobile_status=lambda _st: bridge.mobile_status_signal.emit(),
    )

    server_config = uvicorn.Config(
        engine.app,
        host=cfg.host,
        port=cfg.port,
        log_level="warning",
        log_config=None,
        access_log=False,
    )
    uvicorn_server = uvicorn.Server(server_config)

    def _run_server() -> None:
        try:
            uvicorn_server.run()
        except Exception:
            _excepthook(*sys.exc_info())

    server_thread = threading.Thread(
        target=_run_server, name="VelvetDeskServer", daemon=True
    )
    server_thread.start()

    console_dialog: VelvetDesktopConsole | None = None

    def show_console() -> None:
        nonlocal console_dialog
        if console_dialog is None:
            console_dialog = VelvetDesktopConsole(
                cfg=cfg,
                engine=engine,
                on_pin_changed=lambda: None,
            )
        console_dialog.refresh()
        console_dialog.show()
        console_dialog.raise_()
        console_dialog.activateWindow()

    def refresh_console_if_visible() -> None:
        if console_dialog is not None and console_dialog.isVisible():
            console_dialog.refresh()

    def open_config() -> None:
        try:
            os.startfile(str(cfg.config_path))  # type: ignore[attr-defined]
        except Exception:
            pass

    def reload_config() -> None:
        cfg.load()
        if console_dialog is not None:
            console_dialog.refresh()

    def toggle_caffeine() -> None:
        cur = engine.system._caffeine
        engine.system.set_caffeine(not cur)

    tray_holder: dict[str, VelvetTray] = {}

    def quit_app() -> None:
        uvicorn_server.should_exit = True
        if "tray" in tray_holder:
            tray_holder["tray"].stop()
        qt_app.quit()

    tray = VelvetTray(
        on_show_qr=lambda: bridge.show_qr_signal.emit(),
        on_toggle_caffeine=toggle_caffeine,
        on_open_config=open_config,
        on_reload_config=reload_config,
        on_quit=lambda: bridge.quit_signal.emit(),
        get_clients_count=lambda: len(engine.clients),
        get_caffeine_state=lambda: engine.system._caffeine,
    )
    tray_holder["tray"] = tray

    bridge.show_qr_signal.connect(show_console)
    bridge.quit_signal.connect(quit_app)
    bridge.clients_changed_signal.connect(tray.update_title)
    bridge.clients_changed_signal.connect(lambda _: refresh_console_if_visible())
    bridge.mobile_status_signal.connect(refresh_console_if_visible)

    tray.start()
    splash = VelvetSplashWindow()
    splash.finished.connect(tray.notify_ready)
    splash.start()

    return qt_app.exec()


if __name__ == "__main__":
    sys.exit(main())
