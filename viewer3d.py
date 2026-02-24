import sys
import os
import math
import numpy as np
from PyQt5.QtWidgets import QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout, QSplitter, QLabel, QComboBox, QRadioButton, QButtonGroup, QPushButton, QColorDialog, QFileDialog
from PyQt5.QtCore import Qt
import pyqtgraph.opengl as gl
from PyQt5.QtGui import QColor, QVector3D

class GcodeViewer3D(QWidget):
    def __init__(self):
        super().__init__()
        self.layout = QVBoxLayout()
        self.layout.setContentsMargins(0,0,0,0)
        
        self.view = gl.GLViewWidget()
        self.view.opts['distance'] = 100
        self.layout.addWidget(self.view)
        
        # Setup a bed-like grid (250x250) origin at bottom-left
        grid = gl.GLGridItem()
        grid.setSize(250, 250, 0)
        grid.setSpacing(10, 10, 0)
        grid.translate(125, 125, 0)
        grid.setDepthValue(10) # Draw behind objects
        self.view.addItem(grid)
        
        axis = gl.GLAxisItem()
        axis.setSize(250, 250, 250)
        self.view.addItem(axis)
        
        # Add actual arrows (cones) to indicate positive X (red) and Y (green)
        cone_x = gl.MeshData.cylinder(rows=1, cols=20, radius=[4, 0], length=20)
        arrow_x = gl.GLMeshItem(meshdata=cone_x, smooth=True, color=(1, 0.2, 0.2, 1), computeNormals=True)
        arrow_x.rotate(90, 0, 1, 0)
        arrow_x.translate(250, 0, 0)
        self.view.addItem(arrow_x)
        
        cone_y = gl.MeshData.cylinder(rows=1, cols=20, radius=[4, 0], length=20)
        arrow_y = gl.GLMeshItem(meshdata=cone_y, smooth=True, color=(0.2, 1, 0.2, 1), computeNormals=True)
        arrow_y.rotate(-90, 1, 0, 0)
        arrow_y.translate(0, 250, 0)
        self.view.addItem(arrow_y)
        
        self.setLayout(self.layout)
        self.setLayout(self.layout)
        self.current_mesh_item = None
        self._last_paths = None
        self._cached_verts = None
        self._cached_faces = None
        self._cached_v_angles = None
        
        # Shaders for custom materials
        self.custom_shaders = {}
        self.setup_shaders()
        
    def setup_shaders(self):
        # We now compile shaders dynamically in update_colors to get pixel-perfect dual color
        pass
        
    def apply_material_settings(self, filament_type):
        # Handled in update_colors dynamically now
        pass
            
    def update_colors(self, color_config):
        if self.current_mesh_item is None:
            return
            
        c_mode = color_config.get('mode', 'Single')
        c_colors = color_config.get('colors', [(255, 255, 255)])
        norm_colors = [np.array(c) / 255.0 for c in c_colors]
        rotation_deg = color_config.get('rotation', 0)
        filament_type = color_config.get('material', 'Normal')
        brightness = color_config.get('brightness', 1.0)
        
        from pyqtgraph.opengl.shaders import ShaderProgram, VertexShader, FragmentShader
        
        # We pass object-space normal to the fragment shader so it can accurately calculate rotation!
        # This completely eliminates dual-color interpolation moiré!
        vertex_base = """
            varying vec3 normal;
            varying vec3 t_eye;
            varying vec2 a_vec;
            void main() {
                normal = normalize(gl_NormalMatrix * gl_Normal);
                
                vec3 path_tangent = normalize(vec3((gl_Color.b - 0.5) * 2.0, (gl_Color.a - 0.5) * 2.0, 0.0));
                t_eye = normalize(gl_NormalMatrix * path_tangent);
                
                a_vec = (gl_Color.rg - 0.5) * 2.0;
                
                gl_Position = ftransform();
            }
        """
        
        # Dynamically build color mixing block based on mode
        color_block = ""
        c0 = norm_colors[0]
        if c_mode == 'Single' or len(norm_colors) == 1:
            color_block = f"vec3 baseColor = vec3({c0[0]:.3f}, {c0[1]:.3f}, {c0[2]:.3f});\n"
        else:
            c1 = norm_colors[1] if len(norm_colors) > 1 else c0
            c2 = norm_colors[2] if len(norm_colors) > 2 else c0
            
            color_block = f"""
                float angle = degrees(atan(a_vec.y, a_vec.x));
                if (angle < 0.0) angle += 360.0;
                float shifted = mod(angle - {float(rotation_deg):.1f} + 360.0, 360.0);
                vec3 baseColor;
            """
            if c_mode == 'Dual':
                color_block += f"""
                    if (shifted >= 90.0 && shifted < 270.0) {{
                        baseColor = vec3({c1[0]:.3f}, {c1[1]:.3f}, {c1[2]:.3f});
                    }} else {{
                        baseColor = vec3({c0[0]:.3f}, {c0[1]:.3f}, {c0[2]:.3f});
                    }}
                """
            elif c_mode == 'Triple':
                color_block += f"""
                    if (shifted >= 90.0 && shifted < 210.0) {{
                        baseColor = vec3({c1[0]:.3f}, {c1[1]:.3f}, {c1[2]:.3f});
                    }} else if (shifted >= 210.0 && shifted < 330.0) {{
                        baseColor = vec3({c2[0]:.3f}, {c2[1]:.3f}, {c2[2]:.3f});
                    }} else {{
                        baseColor = vec3({c0[0]:.3f}, {c0[1]:.3f}, {c0[2]:.3f});
                    }}
                """

        # Dynamically build lighting block based on material
        if filament_type == 'Silk':
            # Authentic anisotropic silk reflection forming a "ring"
            lighting_block = f"""
                vec3 n = normalize(normal);
                vec3 l = normalize(vec3(0.5, 0.5, 1.0));
                vec3 v = vec3(0.0, 0.0, 1.0);
                float diff = max(dot(n, l), 0.0);
                
                vec3 h = normalize(l + v);
                float dotTH = dot(normalize(t_eye), h);
                // Kajiya-Kay Anisotropic Highlight
                float sinTH = sqrt(max(1.0 - dotTH*dotTH, 0.0));
                float spec = pow(sinTH, 64.0) * 1.5;
                
                // Scale diffuse and specular by brightness, keeping base color intact
                vec3 finalColor = baseColor * (0.3 + diff * 0.7) * {float(brightness):.3f} + vec3(spec * {float(brightness):.3f});
                
                // Prevent pure white washout by mixing back some baseColor into the highlight at high intensity
                vec3 highlightColor = mix(vec3(1.0), baseColor + vec3(0.6), 0.3); // Tint the highlight slightly with the filament color
                finalColor = baseColor * (0.3 + diff * 0.7) * {float(brightness):.3f} + (highlightColor * spec * {float(brightness):.3f});
                
                // Soft clamp
                finalColor = finalColor / (1.0 + finalColor * 0.2); 
                
                gl_FragColor = vec4(finalColor, 1.0);
            """
        elif filament_type == 'Matte':
            lighting_block = f"""
                vec3 n = normalize(normal);
                vec3 l = normalize(vec3(0.5, 0.5, 1.0));
                float diff = max(dot(n, l), 0.0);
                gl_FragColor = vec4(baseColor * (0.55 + diff * 0.45) * {float(brightness):.3f}, 1.0);
            """
        elif filament_type == 'Transparent':
            lighting_block = f"""
                vec3 n = normalize(normal);
                vec3 l = normalize(vec3(0.5, 0.5, 1.0));
                float diff = max(dot(n, l), 0.0);
                vec3 h = normalize(l + vec3(0,0,1));
                float spec = pow(max(dot(n, h), 0.0), 32.0) * 0.4;
                gl_FragColor = vec4(baseColor * (0.3 + diff * 0.7) * {float(brightness):.3f} + vec3(spec), 0.4);
            """
        else: # Normal PLA
            lighting_block = f"""
                vec3 n = normalize(normal);
                vec3 l = normalize(vec3(0.5, 0.5, 1.0));
                float diff = max(dot(n, l), 0.0);
                vec3 h = normalize(l + vec3(0,0,1));
                float spec = pow(max(dot(n, h), 0.0), 16.0) * 0.2;
                gl_FragColor = vec4(baseColor * (0.3 + diff * 0.7) * {float(brightness):.3f} + vec3(spec), 1.0);
            """
            
        frag_shader = f"""
            varying vec3 normal;
            varying vec3 t_eye;
            varying vec2 a_vec;
            void main() {{
                {color_block}
                {lighting_block}
            }}
        """
        
        shader = ShaderProgram("DynamicShader", [
            VertexShader(vertex_base), FragmentShader(frag_shader)
        ])
        
        glOptions = 'translucent' if filament_type == 'Transparent' else 'opaque'
        self.current_mesh_item.setGLOptions(glOptions)
        self.current_mesh_item.setShader(shader)
            
    def set_gcode_data(self, paths, color_config):
        """
        Convert G-code paths into a 3D mesh (triangle strip or tube) for fast rendering.
        paths: list of dicts with 'points' and 'widths'
        color_config: dict with 'type' (single/dual/triple), 'colors' [(r,g,b)], 'material'
        """
        if self._last_paths is paths and self.current_mesh_item is not None:
            self.update_colors(color_config)
            return
            
        self._last_paths = paths
        
        if self.current_mesh_item:
            self.view.removeItem(self.current_mesh_item)
            self.current_mesh_item = None
            
        if not paths:
            return
            
        # Generate tube mesh for all paths
        verts_list = []
        faces_list = []
        v_angles_list = []
        
        segments = 4 # Lowest poly possible that still looks okay when smooth=True
        
        vertex_offset = 0
            
        all_verts = []
        all_faces = []
        all_norms = []
        all_A_vec = []
        all_tangents = []
        
        for path in paths:
            pts = path['points']
            widths = path['widths']
            
            if len(pts) < 2:
                continue
                
            n_pts = len(pts)
            layer_h = 0.2
            
            dir_vec = np.empty((n_pts, 3), dtype=np.float32)
            dir_vec[:-1] = pts[1:] - pts[:-1]
            dir_vec[-1] = dir_vec[-2] if n_pts > 2 else pts[-1] - pts[-2]
            
            lengths = np.linalg.norm(dir_vec, axis=1, keepdims=True)
            lengths[lengths < 1e-4] = 1.0
            dir_vec /= lengths
            
            up = np.zeros_like(dir_vec)
            up[:, 2] = 1.0
            
            right = np.cross(dir_vec, up)
            r_lens = np.linalg.norm(right, axis=1, keepdims=True)
            valid = (r_lens.ravel() >= 1e-4)
            right[valid] /= r_lens[valid]
            right[~valid] = [1.0, 0.0, 0.0]
            
            up_vecs = np.cross(right, dir_vec)
            up_lens = np.linalg.norm(up_vecs, axis=1, keepdims=True)
            up_vecs[up_lens.ravel() >= 1e-4] /= up_lens[up_lens.ravel() >= 1e-4]
            
            angles = np.linspace(0, 2*np.pi, segments, endpoint=False, dtype=np.float32)
            cos_a = np.cos(angles)
            sin_a = np.sin(angles)
            
            r = (widths / 2.0).astype(np.float32)[:, None, None]
            r = np.clip(r, 0.05, 0.4) # min width to visualize
            
            right_exp = right[:, None, :] 
            cos_exp = cos_a[None, :, None]
            up_exp = up_vecs[:, None, :] 
            sin_exp = sin_a[None, :, None]
            
            d_right = right_exp * (r * cos_exp)
            d_up = up_exp * (layer_h/2.0 * sin_exp)
            
            verts = pts[:, None, :] + d_right + d_up
            
            v_dir = d_right + d_up
            
            # Analytical precise normals
            v_lens = np.linalg.norm(v_dir, axis=-1, keepdims=True)
            v_lens[v_lens == 0] = 1.0
            norms = (v_dir / v_lens).astype(np.float32)
            
            # Tangent logic
            dir_exp = dir_vec[:, None, :]
            tangents = np.broadcast_to(dir_exp, verts.shape).astype(np.float32)
            
            # Cross section true mapping to world space orientation
            P = np.arctan2(dir_vec[:, 1], dir_vec[:, 0])
            A_nozzle = P[:, None] - np.pi/2.0 + angles[None, :]
            
            A_vec_x = np.cos(A_nozzle)
            A_vec_y = np.sin(A_nozzle)
            A_vec = np.stack([A_vec_x, A_vec_y], axis=-1).astype(np.float32)
            
            i = np.arange(n_pts - 1)
            j = np.arange(segments)
            idx_start = vertex_offset + i[:, None] * segments
            j_next = (j + 1) % segments
            
            v0 = idx_start + j
            v1 = idx_start + j_next
            v2 = idx_start + segments + j
            v3 = idx_start + segments + j_next
            
            faces_a = np.stack([v0, v1, v2], axis=-1)
            faces_b = np.stack([v1, v3, v2], axis=-1)
            faces = np.stack([faces_a, faces_b], axis=2).reshape(-1, 3)
            
            all_verts.append(verts.reshape(-1, 3))
            all_faces.append(faces)
            all_norms.append(norms.reshape(-1, 3))
            all_A_vec.append(A_vec.reshape(-1, 2))
            all_tangents.append(tangents.reshape(-1, 3))
            
            vertex_offset += n_pts * segments
            
        if not all_verts:
            return
            
        self._cached_verts = np.concatenate(all_verts, axis=0)
        self._cached_faces = np.concatenate(all_faces, axis=0)
        self._cached_norms = np.concatenate(all_norms, axis=0)
        self._cached_A_vec = np.concatenate(all_A_vec, axis=0)
        self._cached_tangs = np.concatenate(all_tangents, axis=0)
        
        N = len(self._cached_verts)
        self._cached_colors = np.ones((N, 4), dtype=np.float32)
        # Pack precisely (range 0..1)
        self._cached_colors[:, :2] = (self._cached_A_vec + 1.0) / 2.0
        self._cached_colors[:, 2:4] = (self._cached_tangs[:, :2] + 1.0) / 2.0
            
        self.current_mesh_item = gl.GLMeshItem(
            vertexes=self._cached_verts,
            faces=self._cached_faces,
            normals=self._cached_norms,
            vertexColors=self._cached_colors,
            smooth=True,
            computeNormals=False
        )
        
        self.view.addItem(self.current_mesh_item)
        
        # Ensure correct scaling/distance without resetting rotation manually every time
        min_bounds = np.min(self._cached_verts, axis=0)
        max_bounds = np.max(self._cached_verts, axis=0)
        
        center_x = (min_bounds[0] + max_bounds[0]) / 2.0
        center_y = (min_bounds[1] + max_bounds[1]) / 2.0
        center_z = (min_bounds[2] + max_bounds[2]) / 2.0
        self.view.opts['center'] = QVector3D(center_x, center_y, center_z)
        
        size = np.max(max_bounds - min_bounds)
        if size > 0:
            self.view.opts['distance'] = max(size * 1.5, 100.0)
        else:
            self.view.opts['distance'] = 150.0

        # Apply the colors and material finally
        self.update_colors(color_config)
