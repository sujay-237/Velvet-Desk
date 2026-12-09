import math

from PyQt6.QtCore import QPointF, QRectF, Qt, QTimer, pyqtSignal
from PyQt6.QtGui import (
    QColor,
    QFont,
    QGuiApplication,
    QLinearGradient,
    QPainter,
    QPainterPath,
    QPen,
    QRadialGradient,
)
from PyQt6.QtWidgets import QWidget


def _ease_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1.0 - (1.0 - t) ** 3


def _ease_in_expo(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 0.0 if t <= 0.0 else math.pow(2.0, 10.0 * (t - 1.0))


def _trim_path(path: QPainterPath, fraction: float) -> QPainterPath:
    fraction = max(0.0, min(1.0, fraction))
    if fraction <= 0.0:
        return QPainterPath()
    if fraction >= 1.0:
        return path
    sub = QPainterPath()
    steps = 120
    limit = int(steps * fraction)
    for i in range(limit + 1):
        p = path.pointAtPercent(i / steps)
        if i == 0:
            sub.moveTo(p)
        else:
            sub.lineTo(p)
    return sub


class VelvetSplashWindow(QWidget):
    """
    2.0-second frameless Botanical Blossom & Jade-Petrol launch splash:
      0.0s - 0.6s: Jade-Petrol Silk Ribbon Unfurl -> Frosted Petal Ivory card with Sakura blush glow
      0.6s - 1.4s: Calligraphic "V" Monogram + 5-petal blossom crest + VELVETDESK tracking tighten
      1.4s - 2.0s: Exponential ease-in Dock-to-Tray Glide to bottom-right
    """

    finished = pyqtSignal()

    def __init__(self) -> None:
        super().__init__(None)
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.Tool
            | Qt.WindowType.WindowTransparentForInput
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)

        screen = QGuiApplication.primaryScreen()
        geo = screen.geometry() if screen else QRectF(0, 0, 1920, 1080).toRect()
        self.setGeometry(geo)

        self._elapsed_ms = 0
        self._duration_ms = 2000
        self._timer = QTimer(self)
        self._timer.setInterval(16)
        self._timer.timeout.connect(self._on_tick)

        self._v_path = self._build_monogram_path()

    @staticmethod
    def _build_monogram_path() -> QPainterPath:
        p = QPainterPath()
        p.moveTo(-26.0, -24.0)
        p.cubicTo(-18.0, -24.0, -14.0, -10.0, -2.0, 22.0)
        p.cubicTo(8.0, -4.0, 18.0, -22.0, 26.0, -24.0)
        p.cubicTo(20.0, -26.0, 16.0, -18.0, 21.0, -14.0)
        return p

    def start(self) -> None:
        self._elapsed_ms = 0
        self.show()
        self._timer.start()

    def _on_tick(self) -> None:
        self._elapsed_ms += 16
        if self._elapsed_ms >= self._duration_ms:
            self._timer.stop()
            self.hide()
            self.finished.emit()
            return
        self.update()

    def paintEvent(self, event) -> None:  # type: ignore[override]
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        painter.setRenderHint(QPainter.RenderHint.TextAntialiasing, True)

        t = self._elapsed_ms / 1000.0
        w = float(self.width())
        h = float(self.height())
        cx, cy = w * 0.5, h * 0.5

        card_w = 432.0
        card_h = 242.0

        # Phase 3: 1.4s - 2.0s Dock-to-Tray Glide
        glide_scale = 1.0
        glide_alpha = 1.0
        if t >= 1.4:
            p3 = _ease_in_expo((t - 1.4) / 0.6)
            target_x = w - 42.0
            target_y = h - 22.0
            cx = cx + (target_x - cx) * p3
            cy = cy + (target_y - cy) * p3
            glide_scale = max(0.06, 1.0 - 0.92 * p3)
            glide_alpha = max(0.0, 1.0 - p3)

        painter.save()
        painter.translate(cx, cy)
        painter.scale(glide_scale, glide_scale)
        painter.setOpacity(glide_alpha)

        # Phase 1: 0.0s - 0.6s Jade-Petrol Silk Ribbon Unfurl
        if t < 0.28:
            p_line = _ease_out_cubic(t / 0.28)
            half_len = (card_w * 0.5) * p_line
            line_grad = QLinearGradient(-half_len, 0.0, half_len, 0.0)
            line_grad.setColorAt(0.0, QColor("#D5B5C1"))
            line_grad.setColorAt(0.35, QColor("#4E9B88"))
            line_grad.setColorAt(0.65, QColor("#254F5B"))
            line_grad.setColorAt(1.0, QColor("#D5B5C1"))
            pen = QPen(line_grad, 2.8, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap)
            painter.setPen(pen)
            painter.drawLine(QPointF(-half_len, 0.0), QPointF(half_len, 0.0))
            painter.restore()
            return

        unfurl_y = 1.0 if t >= 0.6 else _ease_out_cubic((t - 0.28) / 0.32)
        cur_h = max(3.0, card_h * unfurl_y)
        rect = QRectF(-card_w * 0.5, -cur_h * 0.5, card_w, cur_h)

        # Soft botanical evergreen shadow
        for i in range(4):
            pad = (i + 1) * 3.2
            shadow_col = QColor(45, 59, 52, int(20 * (1.0 - i * 0.22) * unfurl_y))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(shadow_col)
            painter.drawRoundedRect(
                rect.adjusted(-pad, -pad + 4, pad, pad + 6), 20.0 + pad, 20.0 + pad
            )

        # Frosted Blossom Petal card surface with soft Sakura & Jade radial wash
        card_grad = QLinearGradient(rect.topLeft(), rect.bottomRight())
        card_grad.setColorAt(0.0, QColor("#F8F9F8"))
        card_grad.setColorAt(0.55, QColor("#F4F5F3"))
        card_grad.setColorAt(1.0, QColor("#EFE6EA"))
        painter.setBrush(card_grad)
        painter.setPen(QPen(QColor("#8E9294"), 1.15))
        painter.drawRoundedRect(rect, 20.0, 20.0)

        # Clip internal ambient blossom glow inside card
        clip_path = QPainterPath()
        clip_path.addRoundedRect(rect, 20.0, 20.0)
        painter.save()
        painter.setClipPath(clip_path)

        sakura_glow = QRadialGradient(QPointF(rect.right() - 40, rect.top() + 25), 180.0)
        sakura_glow.setColorAt(0.0, QColor(213, 181, 193, 95))
        sakura_glow.setColorAt(1.0, QColor(213, 181, 193, 0))
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(sakura_glow)
        painter.drawEllipse(QPointF(rect.right() - 40, rect.top() + 25), 180.0, 180.0)

        jade_glow = QRadialGradient(QPointF(rect.left() + 45, rect.bottom() - 25), 160.0)
        jade_glow.setColorAt(0.0, QColor(78, 155, 136, 55))
        jade_glow.setColorAt(1.0, QColor(78, 155, 136, 0))
        painter.setBrush(jade_glow)
        painter.drawEllipse(QPointF(rect.left() + 45, rect.bottom() - 25), 160.0, 160.0)
        painter.restore()

        # Subtle top luminous Jade-Petrol silk bar
        if unfurl_y > 0.3:
            bar_grad = QLinearGradient(-46.0, 0.0, 46.0, 0.0)
            bar_grad.setColorAt(0.0, QColor("#4E9B88"))
            bar_grad.setColorAt(1.0, QColor("#254F5B"))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(bar_grad)
            painter.drawRoundedRect(
                QRectF(-46.0, rect.top() + 14.0, 92.0, 3.0), 1.5, 1.5
            )

        # Phase 2: 0.6s - 1.4s Calligraphic Monogram & 5-petal blossom halo
        if t >= 0.6:
            v_prog = min(1.0, (t - 0.6) / 0.5)
            eased_v = _ease_out_cubic(v_prog)
            painter.save()
            painter.translate(0.0, -24.0)

            # 5 delicate Sakura/Jade petals rotating gently into place
            painter.save()
            painter.rotate(eased_v * 18.0)
            for p_idx in range(5):
                painter.save()
                painter.rotate(p_idx * 72.0)
                painter.setPen(QPen(QColor(142, 146, 148, int(90 * eased_v)), 0.8))
                painter.setBrush(QColor(213, 181, 193, int(75 * eased_v)))
                painter.drawEllipse(QPointF(0.0, -24.0), 14.0 * eased_v, 22.0 * eased_v)
                painter.restore()
            painter.restore()

            # Inner frosted halo ring
            painter.setPen(QPen(QColor(78, 155, 136, int(190 * eased_v)), 1.3))
            painter.setBrush(QColor(244, 245, 243, int(215 * eased_v)))
            painter.drawEllipse(QPointF(0.0, 0.0), 34.0, 34.0)

            trimmed = _trim_path(self._v_path, eased_v)
            v_grad = QLinearGradient(-26.0, -24.0, 26.0, 24.0)
            v_grad.setColorAt(0.0, QColor("#254F5B"))
            v_grad.setColorAt(1.0, QColor("#4E9B88"))
            v_pen = QPen(
                v_grad,
                3.4,
                Qt.PenStyle.SolidLine,
                Qt.PenCapStyle.RoundCap,
                Qt.PenJoinStyle.RoundJoin,
            )
            painter.setPen(v_pen)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawPath(trimmed)
            painter.restore()

            if t >= 0.85:
                text_prog = _ease_out_cubic(min(1.0, (t - 0.85) / 0.52))
                tracking_em = 0.40 - (0.40 - 0.15) * text_prog
                font = QFont("Georgia", 15, QFont.Weight.DemiBold)
                font.setLetterSpacing(
                    QFont.SpacingType.PercentageSpacing, 100.0 + tracking_em * 100.0
                )
                painter.setFont(font)
                painter.setPen(QColor(45, 59, 52, int(255 * text_prog)))
                painter.drawText(
                    QRectF(-card_w * 0.5, 28.0, card_w, 34.0),
                    Qt.AlignmentFlag.AlignCenter,
                    "VELVETDESK",
                )

                sub_font = QFont("Segoe UI", 8)
                sub_font.setLetterSpacing(QFont.SpacingType.PercentageSpacing, 128.0)
                painter.setFont(sub_font)
                painter.setPen(QColor(37, 79, 91, int(225 * text_prog)))
                painter.drawText(
                    QRectF(-card_w * 0.5, 62.0, card_w, 22.0),
                    Qt.AlignmentFlag.AlignCenter,
                    "BOTANICAL DESK CONSOLE",
                )

        painter.restore()
