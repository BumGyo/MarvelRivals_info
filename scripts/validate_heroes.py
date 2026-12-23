"""Validate a candidate snapshot before replacing the published data."""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data/heroes.json"
ROLES = {"VANGUARD", "DUELIST", "STRATEGIST"}
NO_STATS = {
    "BLACK CAT": {"THIEVING GRACE", "STEALTHY CATWALK", "MALKIN MISFORTUNE", "GILDED DEAL"},
    "CYCLOPS": {"KINETIC HOVER"},
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def text(value):
    return isinstance(value, str) and bool(value.strip())


def names(obj, where):
    require(all(text(obj.get(lang)) for lang in ("ko", "ja", "en")), f"{where}: invalid names")


def image(url, where):
    require(text(url) and re.fullmatch(r"https://[^/\s]+/[^\s]+", url), f"{where}: invalid image")


def base(obj, where):
    names(obj["names"], where)
    image(obj["avatar"], where)
    stats = obj["base_stats"]
    require(re.fullmatch(r"[1-9]\d*(?: Health)?(?:\s*\+\s*\d+ Regenerative Shield)?",
                         stats["Health"]), f"{where}: invalid health")
    speed = stats["Movement Speed"]
    require(re.fullmatch(r"\d+(?:\.\d+)?\s*m/s", speed) and float(speed[:-3]) > 0,
            f"{where}: invalid speed {speed}")
    require(stats["Movement Mode"] in {"Ground", "Flight"}, f"{where}: invalid movement")


def ability(skill, where, allow_empty=False):
    where += " / " + skill["name"]
    require(text(skill["name"]) and text(skill["description"]), f"{where}: missing text")
    image(skill["icon"], where)
    stats = skill["stats"]
    # Section headings deliberately have an empty value. Repeated labels are valid.
    require(isinstance(stats, list) and (allow_empty or any(row[1] for row in stats)),
            f"{where}: missing stats")
    for pair in stats:
        require(isinstance(pair, list) and len(pair) == 2 and text(pair[0])
                and isinstance(pair[1], str), f"{where}: invalid stat {pair!r}")


def validate(heroes, previous=()):
    require(isinstance(heroes, list) and len(heroes) >= 55, "Incomplete roster")
    old = {h["id"]: h for h in previous}
    ids = set()
    for hero in heroes:
        key, name = hero["id"], hero["name"]
        require(re.fullmatch(r"[a-zA-Z0-9_-]+", key) and key not in ids, f"Invalid or duplicate ID {key}")
        ids.add(key)
        require(hero["role"] in ROLES and hero["role"] in hero["roles"], f"{name}: invalid role")
        if name == "ADAM WARLOCK":
            require(hero["role"] == "STRATEGIST", f"{name}: invalid role")
        base(hero, name)
        before = old.get(key, {})
        forms = hero.get("forms", [hero])
        require(forms and ("forms" not in hero or not hero["skills"]), f"{name}: invalid forms")
        old_forms = {f.get("form_id"): f for f in before.get("forms", [before])}
        seen = set()
        for form in forms:
            fid = form.get("form_id")
            where = f"{name} / {fid}"
            if form is not hero:
                require(type(fid) is int and fid >= 0 and fid not in seen, f"{where}: invalid form ID")
                base(form, where)
            seen.add(fid)
            skills = form["skills"]
            prior = old_forms.get(fid, {}).get("skills", [])
            require(skills and len(skills) >= len(prior), f"{where}: lost skills")
            upgraded = {s["name"] for s in skills if s.get("upgrade")}
            require(all(s["name"] in upgraded for s in prior if s.get("upgrade")), f"{where}: lost upgrade")
            if key.startswith("deadpool-"):
                require(len(upgraded) >= 7 and hero["role"].lower() == key[9:], f"{where}: invalid Deadpool role")
            for skill in skills:
                ability(skill, where, skill["name"] in NO_STATS.get(name, set()))
                if "upgrade" in skill:
                    ability(skill["upgrade"], where)
        require(old_forms.keys() - {None} <= seen, f"{name}: lost forms")
        groups = {}
        for item in hero["teamups"]:
            n = item["loadout_number"]
            require(type(n) is int and n > 0, f"{name}: invalid loadout")
            ability(item, name)
            names(item["partner_name"], name)
            image(item["partner_avatar"], name)
            groups.setdefault(n, []).append(item)
        require(groups and len(groups) * 2 >= len(before.get("teamups", []))
                and set(groups) == set(range(1, len(groups) + 1)), f"{name}: missing loadout")
        for n, pair in groups.items():
            require(sorted(t["tier"] for t in pair) == ["base", "enhanced"]
                    and pair[0]["name"] == pair[1]["name"]
                    and pair[0]["partner_name"] == pair[1]["partner_name"],
                    f"{name}: invalid tier pair {n}")
    require(old.keys() <= ids, f"Missing IDs: {old.keys() - ids}")
    require({"deadpool-" + role.lower() for role in ROLES} <= ids, "Missing Deadpool role")


def baseline():
    result = subprocess.run(["git", "show", "HEAD:data/heroes.json"], cwd=ROOT,
                            capture_output=True, check=False)
    return json.loads(result.stdout) if result.returncode == 0 else []


if __name__ == "__main__":
    candidate = Path(sys.argv[1]) if len(sys.argv) > 1 else DB
    previous = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    current = json.loads(candidate.read_bytes())
    validate(current, json.loads(previous.read_bytes()) if previous and previous.exists() else baseline())
    print(f"Validated {len(current)} heroes, forms, upgrades and paired team-ups.")
