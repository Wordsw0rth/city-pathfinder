import math
# name, country, centre lon/lat, width and height in km
CITIES = {
 "new-york":  ("New York", -73.965, 40.735, 17, 15),
 "london":    ("London", -0.115, 51.508, 18, 13),
 "paris":     ("Paris", 2.342, 48.860, 16, 12),
 "tokyo":     ("Tokyo", 139.745, 35.675, 14, 11),
 "stockholm": ("Stockholm", 18.050, 59.325, 18, 14),
 "istanbul":  ("Istanbul", 29.005, 41.035, 17, 13),
 "sao-paulo": ("São Paulo", -46.645, -23.560, 15, 12),
 "cairo":     ("Cairo", 31.240, 30.050, 15, 12),
 "mumbai":    ("Mumbai", 72.855, 19.030, 16, 20),
 "sydney":    ("Sydney", 151.200, -33.865, 18, 14),
 "barcelona": ("Barcelona", 2.160, 41.395, 14, 11),
 "san-francisco": ("San Francisco", -122.435, 37.765, 15, 13),
 "amsterdam": ("Amsterdam", 4.900, 52.372, 14, 11),
 "saint-petersburg": ("St. Petersburg", 30.305, 59.940, 17, 13),
 "venice":    ("Venice", 12.335, 45.4375, 5.4, 3.6),
 "fez":       ("Fez", -4.978, 34.0635, 3.6, 2.7),
}
WALK = {"venice", "fez"}             # no cars in the old town: streets, alleys, steps and bridges for people on foot
CANALS = {"amsterdam": 5, "venice": 1.5, "saint-petersburg": 6}   # half the width in metres of the narrowest canal that is drawn (9 elsewhere)
KX = 111.320; KY = 110.574
def box(c):
    _, lon, lat, w, h = c; dx = w / 2 / (KX * math.cos(math.radians(lat))); dy = h / 2 / KY
    return lon - dx, lat - dy, lon + dx, lat + dy
