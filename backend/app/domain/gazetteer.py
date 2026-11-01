import re

OTHER_PROVINCE = "Other"

PROVINCE_CITIES: dict[str, tuple[str, ...]] = {
    "Punjab": (
        "Lahore",
        "Faisalabad",
        "Rawalpindi",
        "Multan",
        "Gujranwala",
        "Sialkot",
        "Bahawalpur",
        "Sargodha",
        "Sheikhupura",
        "Jhang",
        "Gujrat",
        "Kasur",
        "Rahim Yar Khan",
        "Sahiwal",
        "Okara",
        "Wah Cantonment",
        "Dera Ghazi Khan",
        "Mianwali",
        "Chiniot",
        "Khanewal",
        "Hafizabad",
        "Kamoke",
        "Sadiqabad",
        "Burewala",
        "Jhelum",
        "Attock",
        "Vehari",
        "Pakpattan",
        "Muzaffargarh",
        "Layyah",
        "Bhakkar",
        "Toba Tek Singh",
        "Narowal",
        "Mandi Bahauddin",
        "Lodhran",
        "Khushab",
        "Chakwal",
        "Murree",
        "Taxila",
        "Daska",
    ),
    "Sindh": (
        "Karachi",
        "Hyderabad",
        "Sukkur",
        "Larkana",
        "Nawabshah",
        "Mirpur Khas",
        "Jacobabad",
        "Shikarpur",
        "Khairpur",
        "Dadu",
        "Thatta",
        "Badin",
        "Umerkot",
        "Tando Allahyar",
        "Ghotki",
        "Kotri",
    ),
    "Khyber Pakhtunkhwa": (
        "Peshawar",
        "Mardan",
        "Abbottabad",
        "Mingora",
        "Swat",
        "Kohat",
        "Dera Ismail Khan",
        "Nowshera",
        "Swabi",
        "Charsadda",
        "Mansehra",
        "Bannu",
        "Haripur",
        "Chitral",
        "Hangu",
        "Lakki Marwat",
        "Karak",
        "Dir",
    ),
    "Balochistan": (
        "Quetta",
        "Gwadar",
        "Turbat",
        "Khuzdar",
        "Chaman",
        "Sibi",
        "Zhob",
        "Hub",
        "Loralai",
        "Dera Murad Jamali",
    ),
    "Islamabad Capital Territory": ("Islamabad",),
    "Gilgit-Baltistan": ("Gilgit", "Skardu", "Hunza"),
    "Azad Jammu and Kashmir": ("Muzaffarabad", "Mirpur", "Kotli", "Rawalakot", "Bagh"),
}

ALIASES: dict[str, str] = {
    "d i khan": "Dera Ismail Khan",
    "dik": "Dera Ismail Khan",
    "dg khan": "Dera Ghazi Khan",
    "d g khan": "Dera Ghazi Khan",
    "ryk": "Rahim Yar Khan",
    "pindi": "Rawalpindi",
    "shaheed benazirabad": "Nawabshah",
    "isb": "Islamabad",
    "khi": "Karachi",
    "lhr": "Lahore",
}

_NOISE = re.compile(r"[^a-z0-9]+")


def _key(name: str) -> str:
    return _NOISE.sub(" ", name.lower()).strip()


_PROVINCE_BY_KEY: dict[str, str] = {
    _key(city): province for province, cities in PROVINCE_CITIES.items() for city in cities
}
_CITY_BY_ALIAS: dict[str, str] = {_key(alias): city for alias, city in ALIASES.items()}


# --- Lookup ---
def canonical_city(name: str) -> str | None:
    key = _key(name)
    if key in _PROVINCE_BY_KEY:
        return key
    alias = _CITY_BY_ALIAS.get(key)
    return None if alias is None else _key(alias)


def is_known_city(name: str) -> bool:
    return canonical_city(name) is not None


def province_of(name: str) -> str:
    key = canonical_city(name)
    return OTHER_PROVINCE if key is None else _PROVINCE_BY_KEY[key]


def city_count() -> int:
    return len(_PROVINCE_BY_KEY)
