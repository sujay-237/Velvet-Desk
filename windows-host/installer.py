import os
import shutil
import subprocess
import sys
import winreg
from pathlib import Path

from PyQt6.QtCore import Qt, QThread, pyqtSignal
from PyQt6.QtGui import QIcon
from PyQt6.QtWidgets import (
    QApplication,
    QCheckBox,
    QDialog,
    QFileDialog,
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QProgressBar,
    QPushButton,
    QVBoxLayout,
)


def get_payload_dir() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS) / "payload"  # type: ignore[attr-defined]
    return Path(__file__).resolve().parent / "dist"


def get_icon_path() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        p = Path(sys._MEIPASS) / "velvetdesk.ico"  # type: ignore[attr-defined]
        if p.exists():
            return p
    return Path(__file__).resolve().parent / "velvetdesk.ico"


def create_shortcut(lnk_path: Path, target_exe: Path, work_dir: Path, icon_path: Path) -> None:
    import pythoncom
    import win32com.client

    pythoncom.CoInitialize()
    shell = win32com.client.Dispatch("WScript.Shell")
    shortcut = shell.CreateShortCut(str(lnk_path))
    shortcut.Targetpath = str(target_exe)
    shortcut.WorkingDirectory = str(work_dir)
    shortcut.IconLocation = str(icon_path if icon_path.exists() else target_exe)
    shortcut.Description = "VelvetDesk — Luxury Phone-to-Laptop Desk Controller"
    shortcut.save()


class InstallWorker(QThread):
    progress = pyqtSignal(int, str)
    finished_ok = pyqtSignal(str)
    failed = pyqtSignal(str)

    def __init__(
        self,
        install_dir: Path,
        desktop_shortcut: bool,
        start_menu_shortcut: bool,
        auto_startup: bool,
    ) -> None:
        super().__init__()
        self.install_dir = install_dir
        self.desktop_shortcut = desktop_shortcut
        self.start_menu_shortcut = start_menu_shortcut
        self.auto_startup = auto_startup

    def run(self) -> None:
        try:
            payload = get_payload_dir()
            src_exe = payload / "VelvetDesk-Host.exe"
            src_cfg = payload / "config.json"
            if not src_exe.exists():
                self.failed.emit(f"Installer payload missing: {src_exe}")
                return

            self.progress.emit(15, "Closing any running VelvetDesk Host…")
            subprocess.run(
                ["taskkill", "/F", "/IM", "VelvetDesk-Host.exe"],
                capture_output=True,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )

            self.progress.emit(35, f"Creating {self.install_dir}…")
            self.install_dir.mkdir(parents=True, exist_ok=True)

            dst_exe = self.install_dir / "VelvetDesk-Host.exe"
            dst_cfg = self.install_dir / "config.json"
            dst_ico = self.install_dir / "velvetdesk.ico"

            self.progress.emit(55, "Copying VelvetDesk-Host.exe…")
            shutil.copy2(src_exe, dst_exe)

            icon_src = get_icon_path()
            if icon_src.exists():
                shutil.copy2(icon_src, dst_ico)

            if src_cfg.exists() and not dst_cfg.exists():
                shutil.copy2(src_cfg, dst_cfg)

            self.progress.emit(75, "Creating Windows shortcuts…")
            if self.desktop_shortcut:
                desktop = Path(os.path.expandvars(r"%USERPROFILE%\Desktop"))
                if desktop.exists():
                    create_shortcut(desktop / "VelvetDesk.lnk", dst_exe, self.install_dir, dst_ico)

            if self.start_menu_shortcut:
                start_menu = Path(
                    os.path.expandvars(r"%APPDATA%\Microsoft\Windows\Start Menu\Programs")
                )
                start_menu.mkdir(parents=True, exist_ok=True)
                create_shortcut(start_menu / "VelvetDesk.lnk", dst_exe, self.install_dir, dst_ico)

            self.progress.emit(88, "Configuring startup & uninstall registration…")
            run_key = r"Software\Microsoft\Windows\CurrentVersion\Run"
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, run_key) as key:
                if self.auto_startup:
                    winreg.SetValueEx(key, "VelvetDesk", 0, winreg.REG_SZ, f'"{dst_exe}"')
                else:
                    try:
                        winreg.DeleteValue(key, "VelvetDesk")
                    except FileNotFoundError:
                        pass

            uninstall_script = self.install_dir / "Uninstall-VelvetDesk.ps1"
            uninstall_script.write_text(
                f'''taskkill /F /IM VelvetDesk-Host.exe 2>$null
Remove-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -Name "VelvetDesk" -ErrorAction SilentlyContinue
Remove-Item -Path "$env:USERPROFILE\\Desktop\\VelvetDesk.lnk" -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\\VelvetDesk.lnk" -Force -ErrorAction SilentlyContinue
Remove-Item -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\VelvetDesk" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path "{self.install_dir}" -Recurse -Force -ErrorAction SilentlyContinue
''',
                encoding="utf-8",
            )

            uninst_key = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\VelvetDesk"
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, uninst_key) as key:
                winreg.SetValueEx(key, "DisplayName", 0, winreg.REG_SZ, "VelvetDesk Host")
                winreg.SetValueEx(key, "DisplayVersion", 0, winreg.REG_SZ, "1.0.0")
                winreg.SetValueEx(key, "Publisher", 0, winreg.REG_SZ, "VelvetDesk")
                winreg.SetValueEx(key, "InstallLocation", 0, winreg.REG_SZ, str(self.install_dir))
                winreg.SetValueEx(key, "DisplayIcon", 0, winreg.REG_SZ, str(dst_ico if dst_ico.exists() else dst_exe))
                winreg.SetValueEx(
                    key,
                    "UninstallString",
                    0,
                    winreg.REG_SZ,
                    f'powershell -NoProfile -ExecutionPolicy Bypass -File "{uninstall_script}"',
                )

            self.progress.emit(100, "VelvetDesk installed successfully!")
            self.finished_ok.emit(str(dst_exe))
        except Exception as exc:
            self.failed.emit(str(exc))


class VelvetInstallerDialog(QDialog):
    def __init__(self) -> None:
        super().__init__(None)
        self.setWindowTitle("VelvetDesk Setup")
        self.setFixedWidth(480)
        icon_p = get_icon_path()
        if icon_p.exists():
            self.setWindowIcon(QIcon(str(icon_p)))

        self.setStyleSheet(
            """
            QDialog {
                background: qlineargradient(
                    x1:0, y1:0, x2:1, y2:1,
                    stop:0 #F4F5F3,
                    stop:0.65 #F2EEF0,
                    stop:1 #EADCE1
                );
                color: #2D3B34;
                font-family: 'Segoe UI', sans-serif;
            }
            QFrame#Card {
                background-color: rgba(255, 255, 255, 0.88);
                border: 1px solid #8E9294;
                border-radius: 16px;
            }
            QLineEdit {
                background-color: #FFFFFF;
                border: 1px solid #8E9294;
                border-radius: 8px;
                padding: 7px 10px;
                font-size: 12px;
                color: #2D3B34;
            }
            QCheckBox {
                font-size: 12px;
                color: #2D3B34;
                spacing: 8px;
            }
            QProgressBar {
                border: 1px solid #8E9294;
                border-radius: 8px;
                background-color: #FFFFFF;
                height: 12px;
                text-align: center;
                font-size: 10px;
            }
            QProgressBar::chunk {
                background: qlineargradient(
                    x1:0, y1:0, x2:1, y2:0,
                    stop:0 #254F5B,
                    stop:1 #4E9B88
                );
                border-radius: 7px;
            }
            QPushButton {
                background: qlineargradient(
                    x1:0, y1:0, x2:1, y2:1,
                    stop:0 #254F5B,
                    stop:1 #4E9B88
                );
                color: #F4F5F3;
                border: none;
                border-radius: 10px;
                padding: 9px 18px;
                font-weight: 600;
                font-size: 12px;
            }
            QPushButton:disabled {
                opacity: 0.55;
            }
            QPushButton#Secondary {
                background-color: #FFFFFF;
                color: #2D3B34;
                border: 1px solid #8E9294;
                padding: 7px 12px;
            }
            """
        )

        root = QVBoxLayout(self)
        root.setContentsMargins(24, 22, 24, 22)
        root.setSpacing(14)

        badge = QLabel("WINDOWS HOST INSTALLER")
        badge.setStyleSheet("color: #4E9B88; font-size: 10px; font-weight: 700; letter-spacing: 2px;")
        root.addWidget(badge)

        title = QLabel("Install VelvetDesk")
        title.setStyleSheet("font-family: 'Georgia', serif; font-size: 22px; font-weight: 700; color: #2D3B34;")
        root.addWidget(title)

        sub = QLabel("Installs VelvetDesk Host, tray shortcuts, and optional Windows startup.")
        sub.setStyleSheet("color: #525E58; font-size: 12px;")
        root.addWidget(sub)

        card = QFrame()
        card.setObjectName("Card")
        cl = QVBoxLayout(card)
        cl.setContentsMargins(16, 14, 16, 14)
        cl.setSpacing(10)

        path_lbl = QLabel("Installation Folder")
        path_lbl.setStyleSheet("font-weight: 600; font-size: 11px; color: #525E58;")
        cl.addWidget(path_lbl)

        path_row = QHBoxLayout()
        default_dir = os.path.expandvars(r"%LOCALAPPDATA%\Programs\VelvetDesk")
        self.dir_input = QLineEdit(default_dir)
        browse_btn = QPushButton("Browse…")
        browse_btn.setObjectName("Secondary")
        browse_btn.clicked.connect(self._browse)
        path_row.addWidget(self.dir_input)
        path_row.addWidget(browse_btn)
        cl.addLayout(path_row)

        self.cb_desktop = QCheckBox("Create Desktop shortcut")
        self.cb_desktop.setChecked(True)
        self.cb_start = QCheckBox("Create Start Menu shortcut")
        self.cb_start.setChecked(True)
        self.cb_startup = QCheckBox("Launch VelvetDesk automatically at Windows login")
        self.cb_startup.setChecked(True)
        self.cb_launch = QCheckBox("Launch VelvetDesk Host when setup completes")
        self.cb_launch.setChecked(True)

        cl.addWidget(self.cb_desktop)
        cl.addWidget(self.cb_start)
        cl.addWidget(self.cb_startup)
        cl.addWidget(self.cb_launch)
        root.addWidget(card)

        self.progress = QProgressBar()
        self.progress.setValue(0)
        self.status_lbl = QLabel("Ready to install.")
        self.status_lbl.setStyleSheet("font-size: 11px; color: #254F5B; font-weight: 600;")
        root.addWidget(self.progress)
        root.addWidget(self.status_lbl)

        btn_row = QHBoxLayout()
        btn_row.addStretch()
        self.cancel_btn = QPushButton("Close")
        self.cancel_btn.setObjectName("Secondary")
        self.cancel_btn.clicked.connect(self.reject)

        self.install_btn = QPushButton("Install VelvetDesk")
        self.install_btn.clicked.connect(self._start_install)

        btn_row.addWidget(self.cancel_btn)
        btn_row.addWidget(self.install_btn)
        root.addLayout(btn_row)

        self._worker: InstallWorker | None = None
        self._installed_exe: str = ""

    def _browse(self) -> None:
        chosen = QFileDialog.getExistingDirectory(self, "Choose Install Folder", self.dir_input.text())
        if chosen:
            self.dir_input.setText(str(Path(chosen) / "VelvetDesk"))

    def _start_install(self) -> None:
        self.install_btn.setEnabled(False)
        self.cancel_btn.setEnabled(False)
        self._worker = InstallWorker(
            install_dir=Path(self.dir_input.text().strip()),
            desktop_shortcut=self.cb_desktop.isChecked(),
            start_menu_shortcut=self.cb_start.isChecked(),
            auto_startup=self.cb_startup.isChecked(),
        )
        self._worker.progress.connect(self._on_progress)
        self._worker.finished_ok.connect(self._on_finished)
        self._worker.failed.connect(self._on_failed)
        self._worker.start()

    def _on_progress(self, pct: int, msg: str) -> None:
        self.progress.setValue(pct)
        self.status_lbl.setText(msg)

    def _on_finished(self, exe_path: str) -> None:
        self._installed_exe = exe_path
        self.cancel_btn.setEnabled(True)
        self.cancel_btn.setText("Done")
        self.install_btn.setText("Finish & Launch")
        self.install_btn.setEnabled(True)
        self.install_btn.clicked.disconnect()
        self.install_btn.clicked.connect(self._finish_launch)
        if not self.cb_launch.isChecked():
            self.install_btn.setText("Installed")
            self.install_btn.setEnabled(False)

    def _on_failed(self, err: str) -> None:
        self.status_lbl.setText(f"Error: {err}")
        self.install_btn.setEnabled(True)
        self.cancel_btn.setEnabled(True)

    def _finish_launch(self) -> None:
        if self._installed_exe and self.cb_launch.isChecked():
            subprocess.Popen(
                [self._installed_exe],
                cwd=str(Path(self._installed_exe).parent),
                creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
                close_fds=True,
            )
        self.accept()


def main() -> int:
    app = QApplication(sys.argv)
    dlg = VelvetInstallerDialog()
    dlg.show()
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
