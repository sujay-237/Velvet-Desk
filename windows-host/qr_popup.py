import io
import os
import shutil
import subprocess
from typing import Callable

import qrcode
from PyQt6.QtCore import Qt
from PyQt6.QtGui import QPixmap
from PyQt6.QtWidgets import (
    QApplication,
    QDialog,
    QFrame,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QVBoxLayout,
)

from config import ConfigManager, get_local_ip


class QRPairingDialog(QDialog):
    """Botanical Blossom & Petrol-Jade QR-Code & USB Wired Mode pairing dialog."""

    def __init__(
        self,
        cfg: ConfigManager,
        on_pin_changed: Callable[[], None],
    ) -> None:
        super().__init__(None)
        self.cfg = cfg
        self.on_pin_changed = on_pin_changed

        self.setWindowTitle("VelvetDesk — Pair Mobile Controller")
        self.setFixedWidth(438)
        self.setWindowFlags(
            Qt.WindowType.Dialog
            | Qt.WindowType.WindowCloseButtonHint
            | Qt.WindowType.WindowStaysOnTopHint
        )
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
                background-color: rgba(255, 255, 255, 0.82);
                border: 1px solid #8E9294;
                border-radius: 16px;
            }
            QFrame#QrFrame {
                background-color: #FFFFFF;
                border: 1px solid #4E9B88;
                border-radius: 18px;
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
                padding: 9px 14px;
                font-weight: 600;
                font-size: 12px;
            }
            QPushButton:hover {
                background: qlineargradient(
                    x1:0, y1:0, x2:1, y2:1,
                    stop:0 #1D3E48,
                    stop:1 #3F8473
                );
            }
            QPushButton#Secondary {
                background-color: #FFFFFF;
                color: #2D3B34;
                border: 1px solid #8E9294;
            }
            QPushButton#Secondary:hover {
                background-color: #EBDCE1;
                border: 1px solid #4E9B88;
            }
            """
        )

        root = QVBoxLayout(self)
        root.setContentsMargins(22, 22, 22, 22)
        root.setSpacing(14)

        badge = QLabel("BOTANICAL DESK CONSOLE")
        badge.setAlignment(Qt.AlignmentFlag.AlignCenter)
        badge.setStyleSheet(
            "color: #4E9B88; font-size: 10px; font-weight: 700; letter-spacing: 2px;"
        )
        root.addWidget(badge)

        title = QLabel("VELVETDESK PAIRING")
        title.setAlignment(Qt.AlignmentFlag.AlignCenter)
        title.setStyleSheet(
            "font-family: 'Georgia', serif; font-size: 19px; font-weight: 700; "
            "letter-spacing: 3px; color: #2D3B34;"
        )
        root.addWidget(title)

        subtitle = QLabel("Scan with VelvetDesk Mobile or connect via USB adb reverse")
        subtitle.setAlignment(Qt.AlignmentFlag.AlignCenter)
        subtitle.setStyleSheet("color: #55635C; font-size: 12px;")
        root.addWidget(subtitle)

        qr_frame = QFrame()
        qr_frame.setObjectName("QrFrame")
        qr_layout = QVBoxLayout(qr_frame)
        qr_layout.setContentsMargins(16, 16, 16, 16)
        self.qr_label = QLabel()
        self.qr_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        qr_layout.addWidget(self.qr_label)
        root.addWidget(qr_frame)

        info_card = QFrame()
        info_card.setObjectName("Card")
        info_layout = QVBoxLayout(info_card)
        info_layout.setContentsMargins(14, 12, 14, 12)
        info_layout.setSpacing(6)

        self.endpoint_label = QLabel()
        self.endpoint_label.setTextInteractionFlags(
            Qt.TextInteractionFlag.TextSelectableByMouse
        )
        self.endpoint_label.setStyleSheet(
            "font-family: 'Consolas', monospace; font-size: 12px; color: #2D3B34;"
        )
        self.pin_label = QLabel()
        self.pin_label.setTextInteractionFlags(
            Qt.TextInteractionFlag.TextSelectableByMouse
        )
        self.pin_label.setStyleSheet(
            "font-family: 'Consolas', monospace; font-size: 15px; font-weight: 700; color: #254F5B;"
        )
        self.usb_label = QLabel("USB Mode: adb reverse tcp:8765 tcp:8765")
        self.usb_label.setTextInteractionFlags(
            Qt.TextInteractionFlag.TextSelectableByMouse
        )
        self.usb_label.setStyleSheet(
            "font-family: 'Consolas', monospace; font-size: 11px; color: #55635C;"
        )

        info_layout.addWidget(self.endpoint_label)
        info_layout.addWidget(self.pin_label)
        info_layout.addWidget(self.usb_label)
        root.addWidget(info_card)

        self.status_label = QLabel("")
        self.status_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.status_label.setStyleSheet("color: #254F5B; font-size: 11px; font-weight: 600;")
        root.addWidget(self.status_label)

        btn_row = QHBoxLayout()
        btn_row.setSpacing(8)

        copy_btn = QPushButton("Copy Pair URI")
        copy_btn.setObjectName("Secondary")
        copy_btn.clicked.connect(self._copy_uri)

        adb_btn = QPushButton("Run ADB Reverse")
        adb_btn.clicked.connect(self._run_adb_reverse)

        regen_btn = QPushButton("New PIN")
        regen_btn.setObjectName("Secondary")
        regen_btn.clicked.connect(self._regen_pin)

        btn_row.addWidget(copy_btn)
        btn_row.addWidget(adb_btn)
        btn_row.addWidget(regen_btn)
        root.addLayout(btn_row)

        self.refresh()

    def _pair_uri(self) -> str:
        ip = get_local_ip()
        return f"velvetdesk://pair?ip={ip}&port={self.cfg.port}&pin={self.cfg.pin}"

    def refresh(self) -> None:
        ip = get_local_ip()
        port = self.cfg.port
        pin = self.cfg.pin
        uri = self._pair_uri()

        qr = qrcode.QRCode(border=2, box_size=7)
        qr.add_data(uri)
        qr.make(fit=True)
        img = qr.make_image(fill_color="#254F5B", back_color="#FFFFFF")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        pix = QPixmap()
        pix.loadFromData(buf.getvalue(), "PNG")
        self.qr_label.setPixmap(
            pix.scaled(
                220,
                220,
                Qt.AspectRatioMode.KeepAspectRatio,
                Qt.TransformationMode.SmoothTransformation,
            )
        )

        self.endpoint_label.setText(f"Wi-Fi Host : ws://{ip}:{port}/ws")
        self.pin_label.setText(f"Pairing PIN: {pin}")
        self.usb_label.setText(f"USB Wired  : adb reverse tcp:{port} tcp:{port}")

    def _copy_uri(self) -> None:
        cb = QApplication.clipboard()
        if cb:
            cb.setText(self._pair_uri())
            self.status_label.setText("Copied pairing URI to clipboard")

    def _regen_pin(self) -> None:
        self.cfg.regenerate_pin()
        self.on_pin_changed()
        self.refresh()
        self.status_label.setText("Generated new 6-digit PIN")

    def _run_adb_reverse(self) -> None:
        adb = shutil.which("adb")
        if not adb:
            cand = os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe")
            if os.path.exists(cand):
                adb = cand
        if not adb:
            self.status_label.setText("adb.exe not found in PATH or Android SDK")
            return
        try:
            port = self.cfg.port
            res = subprocess.run(
                [adb, "reverse", f"tcp:{port}", f"tcp:{port}"],
                capture_output=True,
                text=True,
                timeout=4.0,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            if res.returncode == 0:
                self.status_label.setText(f"USB tunnel active (tcp:{port} -> tcp:{port})")
            else:
                msg = (res.stderr or res.stdout or "No Android device attached").strip()
                self.status_label.setText(msg)
        except Exception as exc:
            self.status_label.setText(f"ADB error: {exc}")
