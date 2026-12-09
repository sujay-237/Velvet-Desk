import io
import os
import shutil
import subprocess
from typing import Any, Callable, Dict

import qrcode
from PyQt6.QtCore import Qt
from PyQt6.QtGui import QIcon, QPixmap
from PyQt6.QtWidgets import (
    QApplication,
    QCheckBox,
    QComboBox,
    QDialog,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QTabWidget,
    QVBoxLayout,
    QWidget,
)

from config import ConfigManager, get_local_ip
from tray import create_tray_qicon


class VelvetDesktopConsole(QDialog):
    """
    Functional Windows Desktop Console for VelvetDesk:
      1. Mobile Remote (Ring/Find Phone, Send Text/Clipboard, Switch Phone Panel, Keep Awake, Battery)
      2. Pairing & USB Tunnel (QR Code, LAN IP, PIN, ADB Reverse)
      3. Hydro AI & Host Controls (Optional Groq AI toggle, Add/Remove API Key, Caffeine, DND)
    """

    def __init__(
        self,
        cfg: ConfigManager,
        engine: Any,
        on_pin_changed: Callable[[], None],
    ) -> None:
        super().__init__(None)
        self.cfg = cfg
        self.engine = engine
        self.on_pin_changed = on_pin_changed

        self.setWindowTitle("VelvetDesk — Desktop Control Console")
        self.setMinimumWidth(520)
        self.setWindowIcon(create_tray_qicon())
        self.setWindowFlags(
            Qt.WindowType.Window
            | Qt.WindowType.WindowCloseButtonHint
            | Qt.WindowType.WindowMinimizeButtonHint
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
            QTabWidget::pane {
                border: 1px solid #8E9294;
                border-radius: 14px;
                background-color: rgba(255, 255, 255, 0.72);
                padding: 6px;
            }
            QTabBar::tab {
                background-color: #FFFFFF;
                color: #525E58;
                border: 1px solid #8E9294;
                border-radius: 9px;
                padding: 7px 14px;
                margin-right: 6px;
                font-weight: 600;
                font-size: 12px;
            }
            QTabBar::tab:selected {
                background: qlineargradient(x1:0, y1:0, x2:1, y2:1, stop:0 #254F5B, stop:1 #4E9B88);
                color: #F4F5F3;
                border: 1px solid #254F5B;
            }
            QFrame#Card {
                background-color: rgba(255, 255, 255, 0.90);
                border: 1px solid #8E9294;
                border-radius: 14px;
            }
            QFrame#QrFrame {
                background-color: #FFFFFF;
                border: 1px solid #4E9B88;
                border-radius: 16px;
            }
            QLineEdit {
                background-color: #FFFFFF;
                border: 1px solid #8E9294;
                border-radius: 9px;
                padding: 7px 10px;
                font-size: 12px;
                color: #2D3B34;
            }
            QCheckBox {
                font-size: 12px;
                color: #2D3B34;
                spacing: 8px;
            }
            QPushButton {
                background: qlineargradient(
                    x1:0, y1:0, x2:1, y2:1,
                    stop:0 #254F5B,
                    stop:1 #4E9B88
                );
                color: #F4F5F3;
                border: none;
                border-radius: 9px;
                padding: 8px 13px;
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
            QPushButton#Danger {
                background-color: #B83245;
                color: #FFFFFF;
            }
            """
        )

        root = QVBoxLayout(self)
        root.setContentsMargins(18, 16, 18, 16)
        root.setSpacing(10)

        header = QHBoxLayout()
        title_col = QVBoxLayout()
        title_col.setSpacing(2)
        badge = QLabel("BOTANICAL DESK CONSOLE")
        badge.setStyleSheet("color: #4E9B88; font-size: 10px; font-weight: 700; letter-spacing: 2px;")
        title = QLabel("VelvetDesk Host")
        title.setStyleSheet("font-family: 'Georgia', serif; font-size: 20px; font-weight: 700; color: #2D3B34;")
        title_col.addWidget(badge)
        title_col.addWidget(title)
        header.addLayout(title_col)
        header.addStretch()

        self.conn_pill = QLabel("0 Phones Connected")
        self.conn_pill.setStyleSheet(
            "background-color: #FFFFFF; border: 1px solid #4E9B88; border-radius: 12px; "
            "padding: 5px 12px; font-size: 11px; font-weight: 700; color: #254F5B;"
        )
        header.addWidget(self.conn_pill)
        root.addLayout(header)

        self.tabs = QTabWidget()
        self.tabs.addTab(self._build_mobile_tab(), "Mobile Remote")
        self.tabs.addTab(self._build_qr_tab(), "Pair & QR")
        self.tabs.addTab(self._build_ai_host_tab(), "Hydro AI & Host")
        root.addWidget(self.tabs)

        self.global_status = QLabel("")
        self.global_status.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.global_status.setStyleSheet("color: #254F5B; font-size: 11px; font-weight: 600;")
        root.addWidget(self.global_status)

        self.refresh()

    # ---------------- Tab 1: Mobile Remote Control ----------------
    def _build_mobile_tab(self) -> QWidget:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(10, 10, 10, 10)
        layout.setSpacing(10)

        # Phone Live Status Card
        status_card = QFrame()
        status_card.setObjectName("Card")
        sc_layout = QVBoxLayout(status_card)
        sc_layout.setContentsMargins(14, 12, 14, 12)
        sc_layout.setSpacing(6)

        lbl_h = QLabel("CONNECTED PHONE STATUS")
        lbl_h.setStyleSheet("font-size: 10px; font-weight: 700; letter-spacing: 1.5px; color: #525E58;")
        self.phone_info_lbl = QLabel("Waiting for phone connection…")
        self.phone_info_lbl.setStyleSheet("font-size: 13px; font-weight: 600; color: #2D3B34;")
        sc_layout.addWidget(lbl_h)
        sc_layout.addWidget(self.phone_info_lbl)

        quick_row = QHBoxLayout()
        ring_btn = QPushButton("Ring / Find Phone")
        ring_btn.clicked.connect(lambda: self._send_mobile("ring", {}))

        vibe_btn = QPushButton("Vibrate Phone")
        vibe_btn.setObjectName("Secondary")
        vibe_btn.clicked.connect(lambda: self._send_mobile("vibrate", {}))

        awake_btn = QPushButton("Toggle Dock Awake")
        awake_btn.setObjectName("Secondary")
        awake_btn.clicked.connect(lambda: self._send_mobile("toggle_awake", {}))

        quick_row.addWidget(ring_btn)
        quick_row.addWidget(vibe_btn)
        quick_row.addWidget(awake_btn)
        sc_layout.addLayout(quick_row)
        layout.addWidget(status_card)

        # Send Text / URL / Clipboard to Phone
        send_card = QFrame()
        send_card.setObjectName("Card")
        send_layout = QVBoxLayout(send_card)
        send_layout.setContentsMargins(14, 12, 14, 12)
        send_layout.setSpacing(8)

        send_h = QLabel("SEND TEXT, URL OR CLIPBOARD TO PHONE")
        send_h.setStyleSheet("font-size: 10px; font-weight: 700; letter-spacing: 1.5px; color: #525E58;")
        send_layout.addWidget(send_h)

        input_row = QHBoxLayout()
        self.push_text_input = QLineEdit()
        self.push_text_input.setPlaceholderText("Type note or https:// link to push to phone…")
        push_btn = QPushButton("Send")
        push_btn.clicked.connect(self._push_text_to_phone)
        clip_btn = QPushButton("Send Clipboard")
        clip_btn.setObjectName("Secondary")
        clip_btn.clicked.connect(self._push_clipboard_to_phone)
        input_row.addWidget(self.push_text_input)
        input_row.addWidget(push_btn)
        input_row.addWidget(clip_btn)
        send_layout.addLayout(input_row)
        layout.addWidget(send_card)

        # Remote Panel Switcher
        nav_card = QFrame()
        nav_card.setObjectName("Card")
        nav_layout = QVBoxLayout(nav_card)
        nav_layout.setContentsMargins(14, 12, 14, 12)
        nav_layout.setSpacing(8)

        nav_h = QLabel("SWITCH PHONE PANEL REMOTELY")
        nav_h.setStyleSheet("font-size: 10px; font-weight: 700; letter-spacing: 1.5px; color: #525E58;")
        nav_layout.addWidget(nav_h)

        grid = QGridLayout()
        grid.setSpacing(6)
        panels = [
            ("Clock", "clock"),
            ("Launcher", "launcher"),
            ("YT Music", "music"),
            ("Shortcuts", "shortcuts"),
            ("Telemetry", "telemetry"),
            ("Hourglass", "hourglass"),
            ("Mixer", "audio"),
            ("2nd Screen", "screen"),
            ("Sync/Alerts", "sync"),
            ("Hydro AI", "ai"),
        ]
        for idx, (label, pid) in enumerate(panels):
            btn = QPushButton(label)
            btn.setObjectName("Secondary")
            btn.clicked.connect(lambda _, target=pid: self._send_mobile("switch_panel", {"panelId": target}))
            grid.addWidget(btn, idx // 5, idx % 5)
        nav_layout.addLayout(grid)
        layout.addWidget(nav_card)

        return page

    # ---------------- Tab 2: QR Pairing & USB ----------------
    def _build_qr_tab(self) -> QWidget:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(10, 10, 10, 10)
        layout.setSpacing(10)

        qr_frame = QFrame()
        qr_frame.setObjectName("QrFrame")
        qr_layout = QVBoxLayout(qr_frame)
        qr_layout.setContentsMargins(12, 12, 12, 12)
        self.qr_label = QLabel()
        self.qr_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        qr_layout.addWidget(self.qr_label)
        layout.addWidget(qr_frame)

        info_card = QFrame()
        info_card.setObjectName("Card")
        info_layout = QVBoxLayout(info_card)
        info_layout.setContentsMargins(14, 10, 14, 10)
        info_layout.setSpacing(4)

        self.endpoint_label = QLabel()
        self.endpoint_label.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
        self.endpoint_label.setStyleSheet("font-family: 'Consolas', monospace; font-size: 12px;")

        self.pin_label = QLabel()
        self.pin_label.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
        self.pin_label.setStyleSheet("font-family: 'Consolas', monospace; font-size: 14px; font-weight: 700; color: #254F5B;")

        self.usb_label = QLabel()
        self.usb_label.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
        self.usb_label.setStyleSheet("font-family: 'Consolas', monospace; font-size: 11px; color: #525E58;")

        self.cb_auto_adb = QCheckBox("Auto-run USB ADB reverse when an Android phone connects")
        self.cb_auto_adb.toggled.connect(self._toggle_auto_adb)

        info_layout.addWidget(self.endpoint_label)
        info_layout.addWidget(self.pin_label)
        info_layout.addWidget(self.usb_label)
        info_layout.addWidget(self.cb_auto_adb)
        layout.addWidget(info_card)

        btn_row = QHBoxLayout()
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
        layout.addLayout(btn_row)
        return page

    # ---------------- Tab 3: Hydro AI & Host Settings ----------------
    def _build_ai_host_tab(self) -> QWidget:
        page = QWidget()
        layout = QVBoxLayout(page)
        layout.setContentsMargins(10, 10, 10, 10)
        layout.setSpacing(10)

        ai_card = QFrame()
        ai_card.setObjectName("Card")
        al = QVBoxLayout(ai_card)
        al.setContentsMargins(14, 12, 14, 12)
        al.setSpacing(8)

        ai_h = QLabel("HYDRO AI ASSISTANT (GROQ · OPTIONAL)")
        ai_h.setStyleSheet("font-size: 10px; font-weight: 700; letter-spacing: 1.5px; color: #525E58;")
        al.addWidget(ai_h)

        self.cb_ai_enabled = QCheckBox("Enable Hydro AI & 'Hey Hydro' / 'Hi Hydro' voice wakeup")
        self.cb_ai_wakeup = QCheckBox("Keep hands-free voice wakeup active on mobile")
        self.cb_ai_tts = QCheckBox("Read AI answers aloud automatically")
        al.addWidget(self.cb_ai_enabled)
        al.addWidget(self.cb_ai_wakeup)
        al.addWidget(self.cb_ai_tts)

        key_lbl = QLabel("Groq API Key")
        key_lbl.setStyleSheet("font-size: 11px; font-weight: 600; color: #525E58;")
        al.addWidget(key_lbl)

        key_row = QHBoxLayout()
        self.groq_key_input = QLineEdit()
        self.groq_key_input.setEchoMode(QLineEdit.EchoMode.Password)
        self.groq_key_input.setPlaceholderText("gsk_...")

        toggle_vis = QPushButton("Show")
        toggle_vis.setObjectName("Secondary")
        toggle_vis.clicked.connect(
            lambda: (
                self.groq_key_input.setEchoMode(
                    QLineEdit.EchoMode.Normal
                    if self.groq_key_input.echoMode() == QLineEdit.EchoMode.Password
                    else QLineEdit.EchoMode.Password
                )
            )
        )
        save_ai = QPushButton("Save AI Settings")
        save_ai.clicked.connect(self._save_ai_settings)

        clear_ai = QPushButton("Remove Key")
        clear_ai.setObjectName("Danger")
        clear_ai.clicked.connect(self._clear_ai_key)

        key_row.addWidget(self.groq_key_input)
        key_row.addWidget(toggle_vis)
        al.addLayout(key_row)

        model_row = QHBoxLayout()
        m_lbl = QLabel("Model:")
        m_lbl.setStyleSheet("font-size: 11px; font-weight: 600; color: #525E58;")
        self.model_combo = QComboBox()
        self.model_combo.setEditable(True)
        self.model_combo.addItems([
            "openai/gpt-oss-120b",
            "openai/gpt-oss-20b",
            "qwen/qwen3.8-27b",
            "llama-3.3-70b-versatile",
        ])

        s_lbl = QLabel("Wake Sensitivity:")
        s_lbl.setStyleSheet("font-size: 11px; font-weight: 600; color: #525E58;")
        self.sens_combo = QComboBox()
        self.sens_combo.addItems(["low", "balanced", "high"])

        model_row.addWidget(m_lbl)
        model_row.addWidget(self.model_combo, 1)
        model_row.addWidget(s_lbl)
        model_row.addWidget(self.sens_combo)
        al.addLayout(model_row)

        wake_lbl = QLabel("Custom Wake Phrases (comma-separated)")
        wake_lbl.setStyleSheet("font-size: 11px; font-weight: 600; color: #525E58;")
        al.addWidget(wake_lbl)
        self.wake_words_input = QLineEdit()
        self.wake_words_input.setPlaceholderText("hey hydro, hi hydro, hydro")
        al.addWidget(self.wake_words_input)

        ai_btns = QHBoxLayout()
        ai_btns.addWidget(save_ai)
        ai_btns.addWidget(clear_ai)
        al.addLayout(ai_btns)
        layout.addWidget(ai_card)

        # Quick Host Controls Card
        host_card = QFrame()
        host_card.setObjectName("Card")
        hl = QVBoxLayout(host_card)
        hl.setContentsMargins(14, 12, 14, 12)
        hl.setSpacing(8)

        host_h = QLabel("WINDOWS HOST QUICK CONTROLS")
        host_h.setStyleSheet("font-size: 10px; font-weight: 700; letter-spacing: 1.5px; color: #525E58;")
        hl.addWidget(host_h)

        hrow = QHBoxLayout()
        caff_btn = QPushButton("Toggle Caffeine")
        caff_btn.setObjectName("Secondary")
        caff_btn.clicked.connect(self._toggle_caffeine)

        dnd_btn = QPushButton("Toggle Focus Assist")
        dnd_btn.setObjectName("Secondary")
        dnd_btn.clicked.connect(self._toggle_dnd)

        cfg_btn = QPushButton("Open config.json")
        cfg_btn.setObjectName("Secondary")
        cfg_btn.clicked.connect(lambda: os.startfile(str(self.cfg.config_path)))  # type: ignore[attr-defined]

        hrow.addWidget(caff_btn)
        hrow.addWidget(dnd_btn)
        hrow.addWidget(cfg_btn)
        hl.addLayout(hrow)
        layout.addWidget(host_card)

        return page

    # ---------------- Actions & Refresh ----------------
    def _send_mobile(self, command: str, payload: Dict[str, Any]) -> None:
        if len(self.engine.clients) == 0:
            self.global_status.setText("No phone connected yet — pair via QR or USB first")
            return
        self.engine.send_mobile_command_from_thread(command, payload)
        self.global_status.setText(f"Sent '{command}' to connected phone")

    def _push_text_to_phone(self) -> None:
        txt = self.push_text_input.text().strip()
        if not txt:
            return
        self._send_mobile("push_text", {"text": txt})
        self.push_text_input.clear()

    def _push_clipboard_to_phone(self) -> None:
        cb = QApplication.clipboard()
        txt = (cb.text() if cb else "").strip()
        if not txt:
            self.global_status.setText("Windows clipboard is empty")
            return
        self._send_mobile("push_text", {"text": txt})

    def _save_ai_settings(self) -> None:
        ai_cfg = self.cfg.data.setdefault("ai", {})
        ai_cfg["enabled"] = self.cb_ai_enabled.isChecked()
        ai_cfg["voiceWakeup"] = self.cb_ai_wakeup.isChecked()
        ai_cfg["readAloud"] = self.cb_ai_tts.isChecked()
        ai_cfg["groqApiKey"] = self.groq_key_input.text().strip()
        ai_cfg["model"] = self.model_combo.currentText().strip() or "openai/gpt-oss-120b"
        ai_cfg["wakeSensitivity"] = self.sens_combo.currentText() or "balanced"
        ai_cfg["wakeWords"] = self.wake_words_input.text().strip() or "hey hydro, hi hydro, hydro"
        self.cfg.save()
        self.engine.broadcast_ai_config_from_thread()
        self.global_status.setText("Saved & synced Hydro AI settings")

    def _toggle_auto_adb(self, checked: bool) -> None:
        self.cfg.data["autoAdb"] = bool(checked)
        self.cfg.save()
        self.global_status.setText("Auto-ADB USB Reverse enabled" if checked else "Auto-ADB disabled")

    def _clear_ai_key(self) -> None:
        self.groq_key_input.clear()
        self.cb_ai_enabled.setChecked(False)
        ai_cfg = self.cfg.data.setdefault("ai", {})
        ai_cfg["enabled"] = False
        ai_cfg["groqApiKey"] = ""
        self.cfg.save()
        self.engine.broadcast_ai_config_from_thread()
        self.global_status.setText("Removed Groq API key and disabled Hydro AI")

    def _toggle_caffeine(self) -> None:
        new_state = self.engine.system.set_caffeine(not self.engine.system._caffeine)
        self.global_status.setText("Caffeine Keep-Awake ON" if new_state else "Caffeine OFF")

    def _toggle_dnd(self) -> None:
        new_state = self.engine.system.set_focus_assist(not self.engine.system._focus_assist)
        self.global_status.setText("Windows Focus Assist ON" if new_state else "Focus Assist OFF")

    def _pair_uri(self) -> str:
        ip = get_local_ip()
        return f"velvetdesk://pair?ip={ip}&port={self.cfg.port}&pin={self.cfg.pin}"

    def refresh(self) -> None:
        count = len(self.engine.clients)
        self.conn_pill.setText(f"{count} Phone{'s' if count != 1 else ''} Connected")

        ms = self.engine.mobile_status
        bat = ms.get("batteryPercent")
        bat_str = f"{bat}%{' (Charging)' if ms.get('batteryCharging') else ''}" if bat is not None else "—"
        panel_str = ms.get("activePanel", "clock")
        awake_str = "On" if ms.get("keepAwake", True) else "Off"
        if count > 0:
            self.phone_info_lbl.setText(
                f"Battery: {bat_str}  ·  Panel: {panel_str}  ·  Dock Awake: {awake_str}"
            )
        else:
            self.phone_info_lbl.setText("Waiting for phone connection…")

        ip = get_local_ip()
        port = self.cfg.port
        pin = self.cfg.pin
        uri = self._pair_uri()

        qr = qrcode.QRCode(border=2, box_size=6)
        qr.add_data(uri)
        qr.make(fit=True)
        img = qr.make_image(fill_color="#254F5B", back_color="#FFFFFF")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        pix = QPixmap()
        pix.loadFromData(buf.getvalue(), "PNG")
        self.qr_label.setPixmap(
            pix.scaled(
                188,
                188,
                Qt.AspectRatioMode.KeepAspectRatio,
                Qt.TransformationMode.SmoothTransformation,
            )
        )

        self.endpoint_label.setText(f"Wi-Fi Host : ws://{ip}:{port}/ws")
        self.pin_label.setText(f"Pairing PIN: {pin}")
        self.usb_label.setText(f"USB Wired  : adb reverse tcp:{port} tcp:{port}")
        self.cb_auto_adb.blockSignals(True)
        self.cb_auto_adb.setChecked(bool(self.cfg.data.get("autoAdb", True)))
        self.cb_auto_adb.blockSignals(False)

        ai_cfg = self.cfg.data.get("ai", {})
        self.cb_ai_enabled.setChecked(bool(ai_cfg.get("enabled", False)))
        self.cb_ai_wakeup.setChecked(bool(ai_cfg.get("voiceWakeup", True)))
        self.cb_ai_tts.setChecked(bool(ai_cfg.get("readAloud", True)))
        self.groq_key_input.setText(str(ai_cfg.get("groqApiKey", "")))
        self.model_combo.setCurrentText(str(ai_cfg.get("model", "openai/gpt-oss-120b")))
        self.sens_combo.setCurrentText(str(ai_cfg.get("wakeSensitivity", "balanced")))
        self.wake_words_input.setText(str(ai_cfg.get("wakeWords", "hey hydro, hi hydro, hydro")))

    def show_tab(self, idx: int) -> None:
        self.tabs.setCurrentIndex(idx)
        self.refresh()
        self.show()
        self.raise_()
        self.activateWindow()

    def _copy_uri(self) -> None:
        cb = QApplication.clipboard()
        if cb:
            cb.setText(self._pair_uri())
            self.global_status.setText("Copied pairing URI to clipboard")

    def _regen_pin(self) -> None:
        self.cfg.regenerate_pin()
        self.on_pin_changed()
        self.refresh()
        self.global_status.setText("Generated new 6-digit PIN")

    def _run_adb_reverse(self) -> None:
        adb = shutil.which("adb")
        if not adb:
            cand = os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe")
            if os.path.exists(cand):
                adb = cand
        if not adb:
            self.global_status.setText("adb.exe not found in PATH or Android SDK")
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
                self.global_status.setText(f"USB tunnel active (tcp:{port} -> tcp:{port})")
            else:
                msg = (res.stderr or res.stdout or "No Android device attached").strip()
                self.global_status.setText(msg)
        except Exception as exc:
            self.global_status.setText(f"ADB error: {exc}")
