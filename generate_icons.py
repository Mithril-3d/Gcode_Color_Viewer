import os
from PIL import Image, ImageDraw

def create_icon_designs():
    size = 256
    
    # Pre-define colors
    magenta = (255, 0, 255, 255)
    cyan = (0, 191, 255, 255)
    
    os.makedirs("icons", exist_ok=True)
    
    # --- Pattern 1: Horizontal Split ---
    img1 = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw1 = ImageDraw.Draw(img1)
    bbox = [16, 16, size - 16, size - 16]
    draw1.pieslice(bbox, 180, 360, fill=magenta)
    draw1.pieslice(bbox, 0, 180, fill=cyan)
    img1.save("icons/app_icon_1_horizontal.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)])
    img1.save("icons/app_icon_1.png")
    
    # --- Pattern 2: Vertical Split ---
    img2 = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw2 = ImageDraw.Draw(img2)
    draw2.pieslice(bbox, 90, 270, fill=magenta)
    draw2.pieslice(bbox, 270, 90, fill=cyan)
    img2.save("icons/app_icon_2_vertical.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)])
    img2.save("icons/app_icon_2.png")
    
    # --- Pattern 3: Diagonal Split ---
    img3 = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw3 = ImageDraw.Draw(img3)
    draw3.pieslice(bbox, 135, 315, fill=magenta)
    draw3.pieslice(bbox, -45, 135, fill=cyan)
    img3.save("icons/app_icon_3_diagonal.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)])
    img3.save("icons/app_icon_3.png")
    
    # --- Pattern 4: Infinity/Twist symbol approximation ---
    # Two overlapping slightly offset circles to mimic a dual-extrusion twist
    img4 = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw4 = ImageDraw.Draw(img4)
    # Background circle (cyan)
    draw4.ellipse([24, 24, size - 24, size - 24], fill=cyan)
    # Foreground swoosh/arc (magenta)
    draw4.pieslice([24, 24, size - 24, size - 24], 180, 360, fill=magenta)
    draw4.pieslice([24, 24, size - 24, size - 24], 90, 180, fill=magenta)
    img4.save("icons/app_icon_4_twist.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)])
    img4.save("icons/app_icon_4.png")

    # --- Pattern 5: Yin-Yang style split ---
    img5 = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw5 = ImageDraw.Draw(img5)
    margin = 16
    # Base circle: Cyan on left, Magenta on right
    draw5.pieslice(bbox, 90, 270, fill=cyan)
    draw5.pieslice(bbox, -90, 90, fill=magenta)
    # Top curve (Magenta pushes into Cyan)
    top_circle = [size//4, margin, size*3//4, size//2]
    draw5.ellipse(top_circle, fill=magenta)
    # Bottom curve (Cyan pushes into Magenta)
    bot_circle = [size//4, size//2, size*3//4, size-margin]
    draw5.ellipse(bot_circle, fill=cyan)
    img5.save("icons/app_icon_5_yinyang.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)])
    img5.save("icons/app_icon_5.png")
    
    print("5 icons generated successfully.")

if __name__ == "__main__":
    create_icon_designs()
