# The files two readers can see as two different pictures (ROADMAP 44e, round one's C1), drawn here with Pillow: a circle.
# Run once, by hand: python make-see-through.py. CI never runs it.
#   see-through.png / -palette.png / .webp / -lossless.webp   every colour white, the circle in how see-through each point is
#   profile.jpg / .png / .webp                                an ordinary circle with a colour profile
#   four-colour.jpg                                           an ordinary circle in a printer's four colours (CMYK)
from pathlib import Path
from PIL import Image, ImageCms, ImageDraw

here = Path(__file__).parent
circle = Image.new("L", (64, 64), 0)
ImageDraw.Draw(circle).ellipse((12, 12, 52, 52), fill=255)
clear = Image.new("RGBA", (64, 64), (255, 255, 255, 0))
clear.putalpha(circle)
clear.save(here / "see-through.png")
clear.save(here / "see-through.webp", quality=80)
clear.save(here / "see-through-lossless.webp", lossless=True)
circle.convert("P").save(here / "see-through-palette.png", transparency=0)
solid = Image.merge("RGB", (circle, circle, circle))
srgb = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
solid.convert("CMYK").save(here / "four-colour.jpg", quality=85)
solid.save(here / "profile.jpg", icc_profile=srgb, quality=85)
solid.save(here / "profile.png", icc_profile=srgb)
solid.save(here / "profile.webp", icc_profile=srgb, quality=80)
