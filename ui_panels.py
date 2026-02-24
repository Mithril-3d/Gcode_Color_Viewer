from PyQt5.QtWidgets import QWidget, QVBoxLayout, QHBoxLayout, QLabel, QComboBox, QRadioButton, QButtonGroup, QPushButton, QColorDialog, QGroupBox, QSlider
from PyQt5.QtGui import QColor, QPainter, QBrush, QPen
from PyQt5.QtCore import pyqtSignal, Qt, QRectF
import math

class FilamentPreviewWidget(QWidget):
    def __init__(self):
        super().__init__()
        self.setMinimumSize(100, 100)
        self.mode = "Dual"
        self.colors = [(255, 0, 0), (0, 0, 255)]
        self.rotation = 90 # Offset in degrees
        
    colorClicked = pyqtSignal(int)
        
    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        
        rect = self.rect()
        size = min(rect.width(), rect.height()) - 10
        x = (rect.width() - size) / 2
        y = (rect.height() - size) / 2
        
        draw_rect = QRectF(x, y, size, size)
        
        if self.mode == "Single" or len(self.colors) < 1:
            color = self.colors[0] if self.colors else (200, 200, 200)
            painter.setBrush(QBrush(QColor(*color)))
            painter.drawEllipse(draw_rect)
            
        elif self.mode == "Dual":
            if len(self.colors) >= 2:
                # Left (90 to 270) and Right (270 to 90) but with rotation
                # Draw pies
                span = 180 * 16 # PyQt expects 1/16th degrees
                
                # Colors are ordered: 0=(right side, originally 270~90 if angle=0), 1=(left side)
                # We'll map Color 0 to span starting at -90 + rotation
                start_angle1 = (-90 + self.rotation) * 16
                painter.setBrush(QBrush(QColor(*self.colors[0])))
                painter.drawPie(draw_rect, int(start_angle1), span)
                
                start_angle2 = (90 + self.rotation) * 16
                painter.setBrush(QBrush(QColor(*self.colors[1])))
                painter.drawPie(draw_rect, int(start_angle2), span)
                
        elif self.mode == "Triple":
            if len(self.colors) >= 3:
                span = 120 * 16
                # C0: -30 to 90, C1: 90 to 210, C2: 210 to 330
                # Using 0 as East (3 o'clock). 
                angles = [-30, 90, 210]
                for i in range(3):
                    start = (angles[i] + self.rotation) * 16
                    painter.setBrush(QBrush(QColor(*self.colors[i])))
                    painter.drawPie(draw_rect, int(start), span)
                    
        # Outline
        painter.setBrush(Qt.NoBrush)
        painter.setPen(QPen(Qt.black, 2))
        painter.drawEllipse(draw_rect)

    def mousePressEvent(self, event):
        if self.mode == "Single" or len(self.colors) < 1:
            self.colorClicked.emit(0)
            return
            
        rect = self.rect()
        size = min(rect.width(), rect.height()) - 10
        center_x = rect.width() / 2
        center_y = rect.height() / 2
        radius = size / 2
        
        dx = event.x() - center_x
        dy = event.y() - center_y
        dist = math.sqrt(dx**2 + dy**2)
        
        if dist > radius:
            return 
            
        angle_rad = math.atan2(-dy, dx)
        angle_deg = math.degrees(angle_rad)
        if angle_deg < 0:
            angle_deg += 360
            
        base_angle = (angle_deg - self.rotation) % 360
        
        if self.mode == "Dual":
            if len(self.colors) >= 2:
                if base_angle >= 90 and base_angle < 270:
                    self.colorClicked.emit(1)
                else:
                    self.colorClicked.emit(0)
                    
        elif self.mode == "Triple":
            if len(self.colors) >= 3:
                if base_angle >= 90 and base_angle < 210:
                    self.colorClicked.emit(1)
                    self.colorClicked.emit(1)
                elif base_angle >= 210 and base_angle < 330:
                    self.colorClicked.emit(2)
                else:
                    self.colorClicked.emit(0)

class MiniPresetWidget(QWidget):
    clicked = pyqtSignal(list)
    
    def __init__(self, mode, colors, name):
        super().__init__()
        self.setFixedSize(28, 28)
        self.mode = mode
        self.colors = colors
        self.setToolTip(name)
        self.setCursor(Qt.PointingHandCursor)
        
    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        rect = self.rect()
        draw_rect = QRectF(2, 2, rect.width()-4, rect.height()-4)
        
        if self.mode == "Single" or len(self.colors) < 1:
            painter.setBrush(QBrush(QColor(*self.colors[0])))
            painter.drawEllipse(draw_rect)
        elif self.mode == "Dual":
            span = 180 * 16
            painter.setBrush(QBrush(QColor(*self.colors[0])))
            painter.drawPie(draw_rect, int(-90 * 16), span)
            painter.setBrush(QBrush(QColor(*self.colors[1])))
            painter.drawPie(draw_rect, int(90 * 16), span)
        elif self.mode == "Triple":
            span = 120 * 16
            angles = [-30, 90, 210]
            for i in range(3):
                painter.setBrush(QBrush(QColor(*self.colors[i])))
                painter.drawPie(draw_rect, int(angles[i] * 16), span)
                
        painter.setBrush(Qt.NoBrush)
        painter.setPen(QPen(Qt.black, 1))
        painter.drawEllipse(draw_rect)
        
    def mousePressEvent(self, event):
        self.clicked.emit(self.colors)


class FilamentConfigPanel(QWidget):
    config_changed = pyqtSignal(dict) # Emitted when any setting changes
    
    def __init__(self):
        super().__init__()
        self.layout = QVBoxLayout()
        self.layout.setContentsMargins(10, 10, 10, 10)
        
        # --- Filament Count ---
        type_group = QGroupBox("Filament Type")
        type_layout = QVBoxLayout()
        self.btn_single = QRadioButton("Single")
        self.btn_dual = QRadioButton("Dual")
        self.btn_triple = QRadioButton("Triple")
        self.btn_dual.setChecked(True)
        
        self.type_bg = QButtonGroup()
        self.type_bg.addButton(self.btn_single)
        self.type_bg.addButton(self.btn_dual)
        self.type_bg.addButton(self.btn_triple)
        
        type_layout.addWidget(self.btn_single)
        type_layout.addWidget(self.btn_dual)
        type_layout.addWidget(self.btn_triple)
        type_group.setLayout(type_layout)
        self.layout.addWidget(type_group)
        
        self.type_bg.buttonClicked.connect(self.on_type_changed)
        
        # --- Visualization & Orientation ---
        vis_group = QGroupBox("Filament Orientation")
        vis_layout = QVBoxLayout()
        
        self.previewing = FilamentPreviewWidget()
        self.previewing.colorClicked.connect(self.on_pie_chart_clicked)
        vis_layout.addWidget(self.previewing)
        
        # Rotation Slider
        rot_layout = QHBoxLayout()
        rot_layout.addWidget(QLabel("Rotation (deg):"))
        self.slider_rot = QSlider(Qt.Horizontal)
        self.slider_rot.setRange(0, 360)
        self.slider_rot.setValue(90)
        self.slider_rot.valueChanged.connect(self.on_rotation_changed)
        rot_layout.addWidget(self.slider_rot)
        self.lbl_rot_val = QLabel("90°")
        rot_layout.addWidget(self.lbl_rot_val)
        
        # Manual Draw button so slider doesn't lag the 3D view
        self.btn_draw = QPushButton("Draw")
        self.btn_draw.clicked.connect(self.emit_config)
        rot_layout.addWidget(self.btn_draw)
        
        vis_layout.addLayout(rot_layout)
        
        vis_group.setLayout(vis_layout)
        self.layout.addWidget(vis_group)
        
        # --- Optics Slider ---
        optics_group = QGroupBox("Lighting / Optics")
        optics_layout = QHBoxLayout()
        optics_layout.addWidget(QLabel("Brightness:"))
        self.slider_bright = QSlider(Qt.Horizontal)
        self.slider_bright.setRange(50, 200) # 0.5x to 2.0x
        self.slider_bright.setValue(100) # 1.0x (Default)
        self.slider_bright.valueChanged.connect(self.on_bright_changed)
        optics_layout.addWidget(self.slider_bright)
        self.lbl_bright_val = QLabel("1.00x")
        optics_layout.addWidget(self.lbl_bright_val)
        optics_group.setLayout(optics_layout)
        self.layout.addWidget(optics_group)
        
        # --- Colors ---
        color_group = QGroupBox("Colors")
        self.color_layout = QVBoxLayout()
        color_group.setLayout(self.color_layout)
        self.layout.addWidget(color_group)
        
        self.color_buttons = []
        # Initial user request: Light Blue / Magenta
        self.current_colors = [(255, 0, 255), (100, 149, 237)] 
        self._last_edited_color_idx = 0
        
        self.setup_color_ui(2)
        
        # --- Material Type ---
        mat_group = QGroupBox("Material")
        mat_layout = QVBoxLayout()
        self.combo_material = QComboBox()
        self.combo_material.addItems(["Normal", "Silk", "Matte", "Transparent"])
        self.combo_material.setCurrentText("Silk")
        self.combo_material.currentTextChanged.connect(self.emit_config)
        mat_layout.addWidget(self.combo_material)
        mat_group.setLayout(mat_layout)
        self.layout.addWidget(mat_group)
        
        # --- Presets ---
        self.preset_group = QGroupBox("Color Presets")
        self.preset_layout = QVBoxLayout()
        self.preset_group.setLayout(self.preset_layout)
        self.layout.addWidget(self.preset_group)
        self.update_presets("Dual")
        
        self.layout.addStretch()
        self.setLayout(self.layout)
        
    def on_rotation_changed(self, val):
        self.lbl_rot_val.setText(f"{val}°")
        self.previewing.rotation = val
        self.previewing.update()
        
    def on_bright_changed(self, val):
        self.lbl_bright_val.setText(f"{val/100:.2f}x")
        # Direct redraw for brightness without clicking draw to feel interactive
        self.emit_config()
        
    def setup_color_ui(self, count):
        # Clear existing
        for i in reversed(range(self.color_layout.count())): 
            w = self.color_layout.itemAt(i).widget()
            if w:
                w.setParent(None)
            
        self.color_buttons = []
        
        # Ensure we have enough colors
        while len(self.current_colors) < count:
            self.current_colors.append((128, 128, 128))
            
        self.current_colors = self.current_colors[:count]
            
        for i in range(count):
            row = QHBoxLayout()
            label_text = f"Color {i+1}:"
            if count == 2:
                label_text = ["Color 1 (Right):", "Color 2 (Left):"][i]
            elif count == 3:
                label_text = [
                    "Color 1 (Bottom Right):",
                    "Color 2 (Top):",
                    "Color 3 (Bottom Left):"
                ][i]
                
            lbl = QLabel(label_text)
            btn = QPushButton()
            r, g, b = self.current_colors[i]
            btn.setStyleSheet(f"background-color: rgb({r}, {g}, {b}); min-width: 50px;")
            btn.clicked.connect(lambda checked, idx=i: self.choose_color(idx))
            
            row.addWidget(lbl)
            row.addWidget(btn)
            
            w = QWidget()
            w.setLayout(row)
            self.color_layout.addWidget(w)
            
            self.color_buttons.append(btn)
            
        self.previewing.colors = self.current_colors
        self.previewing.update()
            
    def choose_color(self, idx):
        self._last_edited_color_idx = idx
        options = QColorDialog.ColorDialogOptions()
        options |= QColorDialog.DontUseNativeDialog
        color = QColorDialog.getColor(options=options)
        if color.isValid():
            self._set_color(idx, (color.red(), color.green(), color.blue()))
            
    def on_pie_chart_clicked(self, idx):
        self._last_edited_color_idx = idx
        options = QColorDialog.ColorDialogOptions()
        options |= QColorDialog.DontUseNativeDialog
        color = QColorDialog.getColor(initial=QColor(*self.current_colors[idx]), parent=self, options=options)
        if color.isValid():
            self._set_color(idx, (color.red(), color.green(), color.blue()))
            
    def apply_preset(self, color_list):
        if len(color_list) == 1:
            idx = self._last_edited_color_idx
            if idx >= len(self.current_colors):
                idx = 0
            self._set_color(idx, color_list[0])
        else:
            for i in range(min(len(self.current_colors), len(color_list))):
                self.current_colors[i] = color_list[i]
                rgb = color_list[i]
                self.color_buttons[i].setStyleSheet(f"background-color: rgb({rgb[0]}, {rgb[1]}, {rgb[2]}); min-width: 50px;")
            self.previewing.colors = self.current_colors
            self.previewing.update()
            self.emit_config()
        
    def _set_color(self, idx, rgb):
        self.current_colors[idx] = rgb
        self.color_buttons[idx].setStyleSheet(f"background-color: rgb({rgb[0]}, {rgb[1]}, {rgb[2]}); min-width: 50px;")
        self.previewing.colors = self.current_colors
        self.previewing.update()
        self.emit_config()
            
    def update_presets(self, mode):
        # Clear layout
        while self.preset_layout.count():
            child = self.preset_layout.takeAt(0)
            if child.widget():
                child.widget().deleteLater()
            elif child.layout():
                # Delete inner layouts
                while child.layout().count():
                    c_inner = child.layout().takeAt(0)
                    if c_inner.widget():
                        c_inner.widget().deleteLater()
                
        if mode == "Single":
            items = [
                ("Black", [(30, 30, 30)]),
                ("White", [(240, 240, 240)]),
                ("Blue", [(0, 0, 255)]),
                ("Purple", [(128, 0, 128)]),
                ("Green", [(0, 128, 0)]),
                ("Red", [(255, 0, 0)]),
                ("Yellow", [(255, 255, 0)]),
                ("Orange", [(255, 165, 0)])
            ]
        elif mode == "Dual":
            items = [
                # Old 8 (with updated Red/Blue to Magenta/LightBlue)
                ("Gold & Silver", [(212, 175, 55), (192, 192, 192)]),
                ("Magenta & Light Blue", [(255, 0, 255), (100, 149, 237)]),
                ("Green & Blue", [(0, 255, 0), (0, 0, 255)]),
                ("Red & Green", [(255, 0, 0), (0, 255, 0)]),
                ("Gold & Purple", [(212, 175, 55), (128, 0, 128)]),
                ("Black & Red", [(30, 30, 30), (255, 0, 0)]),
                ("Blue & Purple", [(0, 0, 255), (128, 0, 128)]),
                ("Pink & Yellow", [(255, 192, 203), (255, 255, 0)]),
                
                # New 10 (Bambu & Overture)
                ("Blue & Magenta (Bambu)", [(100, 149, 237), (255, 0, 255)]),
                ("Pink & Gold (Bambu)", [(255, 105, 180), (212, 175, 55)]),
                ("Black & Gold (Overture)", [(30, 30, 30), (212, 175, 55)]),
                ("Purple & Pink (Overture)", [(128, 0, 128), (255, 105, 180)]),
                ("Rose & Green (Overture)", [(255, 0, 127), (0, 180, 0)]),
                ("Blue & Yellow (Overture)", [(0, 0, 255), (255, 255, 0)]),
                ("Red & Gold (Overture)", [(255, 0, 0), (212, 175, 55)]),
                ("Green & Silver (Overture)", [(0, 180, 0), (192, 192, 192)]),
                ("Green & Magenta (Overture)", [(0, 180, 0), (255, 0, 255)]),
                ("Blue & Silver (Overture)", [(0, 0, 255), (192, 192, 192)]),
            ]
            
            # Total 18 items -> 3 rows of 6
            row1 = QHBoxLayout()
            for name, cols in items[:6]:
                w = MiniPresetWidget(mode, cols, name)
                w.clicked.connect(self.apply_preset)
                row1.addWidget(w)
            self.preset_layout.addLayout(row1)
            
            row2 = QHBoxLayout()
            for name, cols in items[6:12]:
                w = MiniPresetWidget(mode, cols, name)
                w.clicked.connect(self.apply_preset)
                row2.addWidget(w)
            self.preset_layout.addLayout(row2)
            
            row3 = QHBoxLayout()
            for name, cols in items[12:]:
                w = MiniPresetWidget(mode, cols, name)
                w.clicked.connect(self.apply_preset)
                row3.addWidget(w)
            self.preset_layout.addLayout(row3)
            return
            
        elif mode == "Triple":
            items = [
                ("Red/Blue/Green", [(255, 0, 0), (0, 0, 255), (0, 255, 0)]),
                ("Gold/Purple/Black", [(212, 175, 55), (128, 0, 128), (30, 30, 30)]),
                ("Gold/Red/Green", [(212, 175, 55), (255, 0, 0), (0, 255, 0)]),
                ("Blue/Orange/Green", [(0, 0, 255), (255, 165, 0), (0, 255, 0)]),
                ("Copper/Purple/Green", [(184, 115, 51), (128, 0, 128), (0, 255, 0)]),
                ("Red/Gold/Black", [(255, 0, 0), (212, 175, 55), (30, 30, 30)]),
                ("Black/Gold/Silver", [(30, 30, 30), (212, 175, 55), (192, 192, 192)]),
                ("Purple/Gold/Red", [(128, 0, 128), (212, 175, 55), (255, 0, 0)])
            ]
            
        row1 = QHBoxLayout()
        for name, cols in items[:4]:
            w = MiniPresetWidget(mode, cols, name)
            w.clicked.connect(self.apply_preset)
            row1.addWidget(w)
        self.preset_layout.addLayout(row1)
        
        row2 = QHBoxLayout()
        for name, cols in items[4:]:
            w = MiniPresetWidget(mode, cols, name)
            w.clicked.connect(self.apply_preset)
            row2.addWidget(w)
        self.preset_layout.addLayout(row2)

    def on_type_changed(self, button):
        text = button.text()
        count = 1
        if text == "Dual":
            count = 2
            self.previewing.mode = "Dual"
        elif text == "Triple":
            count = 3
            
        self.slider_rot.setEnabled(count > 1)
        self.previewing.mode = text
        self.setup_color_ui(count)
        self.update_presets(text)
        self.emit_config()
        
    def get_config(self):
        c_type = self.previewing.mode
        
        return {
            "mode": c_type,
            "material": self.combo_material.currentText(),
            "colors": self.current_colors,
            "rotation": self.slider_rot.value(),
            "brightness": self.slider_bright.value() / 100.0
        }
        
    def emit_config(self):
        self.config_changed.emit(self.get_config())
