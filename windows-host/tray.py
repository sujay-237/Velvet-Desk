from typing import Callable

from PyQt6.QtCore import Qt
from PyQt6.QtGui import QAction, QColor, QIcon, QPainter, QPainterPath, QPen, QPixmap
from PyQt6.QtWidgets import QMenu, QSystemTrayIcon


def create_tray_qicon() -> QIcon:
    """Render a crisp 64x64 Botanical Petrol-Jade & Sakura crest QIcon natively in Qt."""
    size = 64
    pix = QPixmap(size, size)
    pix.fill(Qt.GlobalColor.transparent)

    painter = QPainter(pix)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)

    # Outer Blossom Ivory medallion with Blush Sakura rim
    painter.setBrush(QColor("#F4F5F3"))
    painter.setPen(QPen(QColor("#D5B5C1"), 3.0))
    painter.drawEllipse(3, 3, 58, 58)

    # Inner Deep Petrol medallion with Jade highlight ring
    painter.setBrush(QColor("#254F5B"))
    painter.setPen(QPen(QColor("#4E9B88"), 2.5))
    painter.drawEllipse(7, 7, 50, 50)

    # Crisp Ivory calligraphic 'V'
    path = QPainterPath()
    path.moveTo(20.0, 21.0)
    path.lineTo(32.0, 45.0)
    path.lineTo(44.0, 21.0)
    pen = QPen(
        QColor("#F4F5F3"),
        5.0,
        Qt.PenStyle.SolidLine,
        Qt.PenCapStyle.RoundCap,
        Qt.PenJoinStyle.RoundJoin,
    )
    painter.setPen(pen)
    painter.setBrush(Qt.BrushStyle.NoBrush)
    painter.drawPath(path)
    painter.end()

    return QIcon(pix)


class VelvetTray:
    """Native PyQt6 QSystemTrayIcon running cleanly on the main Qt event loop."""

    def __init__(
        self,
        on_show_qr: Callable[[], None],
        on_toggle_caffeine: Callable[[], None],
        on_open_config: Callable[[], None],
        on_reload_config: Callable[[], None],
        on_quit: Callable[[], None],
        get_clients_count: Callable[[], int],
        get_caffeine_state: Callable[[], bool],
    ) -> None:
        self.on_show_qr = on_show_qr
        self.on_toggle_caffeine = on_toggle_caffeine
        self.on_open_config = on_open_config
        self.on_reload_config = on_reload_config
        self.on_quit = on_quit
        self.get_clients_count = get_clients_count
        self.get_caffeine_state = get_caffeine_state

        self._qicon = create_tray_qicon()
        self.tray = QSystemTrayIcon(self._qicon)
        self.tray.setToolTip("VelvetDesk Host")

        self.menu = QMenu()
        self.open_console_action = QAction("Open Desktop Console", self.menu)
        self.open_console_action.triggered.connect(lambda: self.on_show_qr())

        self.show_qr_action = QAction("Show QR Pairing", self.menu)
        self.show_qr_action.triggered.connect(lambda: self.on_show_qr())

        self.clients_action = QAction("Connected Phones: 0", self.menu)
        self.clients_action.setEnabled(False)

        self.caffeine_action = QAction("Keep Awake (Caffeine)", self.menu)
        self.caffeine_action.setCheckable(True)
        self.caffeine_action.triggered.connect(lambda: self.on_toggle_caffeine())

        self.open_cfg_action = QAction("Open config.json", self.menu)
        self.open_cfg_action.triggered.connect(lambda: self.on_open_config())

        self.reload_cfg_action = QAction("Reload Config", self.menu)
        self.reload_cfg_action.triggered.connect(lambda: self.on_reload_config())

        self.quit_action = QAction("Exit VelvetDesk Host", self.menu)
        self.quit_action.triggered.connect(lambda: self.on_quit())

        self.menu.addAction(self.open_console_action)
        self.menu.addAction(self.show_qr_action)
        self.menu.addAction(self.clients_action)
        self.menu.addSeparator()
        self.menu.addAction(self.caffeine_action)
        self.menu.addAction(self.open_cfg_action)
        self.menu.addAction(self.reload_cfg_action)
        self.menu.addSeparator()
        self.menu.addAction(self.quit_action)
        self.menu.aboutToShow.connect(self._sync_menu_state)

        self.tray.setContextMenu(self.menu)
        self.tray.activated.connect(self._on_activated)

    def _sync_menu_state(self) -> None:
        self.clients_action.setText(f"Connected Phones: {self.get_clients_count()}")
        self.caffeine_action.setChecked(bool(self.get_caffeine_state()))

    def _on_activated(self, reason: QSystemTrayIcon.ActivationReason) -> None:
        if reason in (
            QSystemTrayIcon.ActivationReason.Trigger,
            QSystemTrayIcon.ActivationReason.DoubleClick,
        ):
            self.on_show_qr()

    def start(self) -> None:
        self.tray.show()

    def notify_ready(self) -> None:
        try:
            self.tray.showMessage(
                "VelvetDesk",
                "VelvetDesk Host Ready — Scan QR to Pair",
                self._qicon,
                4000,
            )
        except Exception:
            pass

    def update_title(self, clients: int) -> None:
        try:
            self.tray.setToolTip(f"VelvetDesk Host ({clients} connected)")
            self._sync_menu_state()
        except Exception:
            pass

    def stop(self) -> None:
        try:
            self.tray.hide()
        except Exception:
            pass
