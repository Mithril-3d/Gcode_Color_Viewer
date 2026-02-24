from PIL import Image, ImageDraw

def create_icon():
    # Create a 256x256 image with transparent background
    size = 256
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # Outer circle for the spool/filament base
    margin = 16
    bbox = [margin, margin, size - margin, size - margin]
    
    # Draw top half (Magenta/Pinkish)
    draw.pieslice(bbox, 180, 360, fill=(255, 0, 255, 255))
    
    # Draw bottom half (Cyan/Light Blue)
    draw.pieslice(bbox, 0, 180, fill=(0, 191, 255, 255))
    
    # Draw inner hole of the spool
    inner_margin = size // 3
    inner_bbox = [inner_margin, inner_margin, size - inner_margin, size - inner_margin]
    draw.ellipse(inner_bbox, fill=(40, 40, 40, 255))
    
    # Save as ICO file
    img.save("app_icon.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)])
    print("app_icon.ico created successfully.")

if __name__ == "__main__":
    create_icon()
