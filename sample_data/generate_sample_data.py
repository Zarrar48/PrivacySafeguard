import argparse
import csv
import random
from pathlib import Path

HEADER = ["name", "cnic", "phone", "email", "age", "city", "department", "salary"]

FIRST_NAMES = [
    "Ahmad", "Ali", "Sara", "Hira", "Usman", "Zainab", "Bilal", "Fatima", "Hamza", "Ayesha",
    "Hassan", "Maryam", "Omar", "Noor", "Taha", "Iqra", "Saad", "Mahnoor", "Danish", "Rabia",
    "Faisal", "Anum", "Junaid", "Sana", "Kamran", "Laiba", "Waqar", "Hania", "Rehan", "Eman",
]
LAST_NAMES = [
    "Testani", "Samplewal", "Faux", "Mockzai", "Dummyani", "Fakhri", "Synthia", "Placeholdi",
    "Exemplar", "Demoza", "Trialkhan", "Pilotani", "Mimicwal", "Stubbs", "Replica", "Proxyani",
]
CITIES = [
    "Lahore", "Karachi", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar",
    "Quetta", "Sargodha", "Gujranwala", "Sialkot", "Hyderabad", "Bahawalpur", "Abbottabad",
]
DEPARTMENTS = ["AI", "CS", "SE", "EE", "DS", "CY"]
AREA_CODES = ["35202", "35201", "35203", "61101", "42101", "37405", "17301", "54400"]


# --- Row generation ---
def build_row(rng: random.Random, index: int) -> list[str]:
    first = rng.choice(FIRST_NAMES)
    last = rng.choice(LAST_NAMES)
    cnic = f"9{rng.choice(AREA_CODES)[1:]}-{rng.randrange(10**7):07d}-{rng.randrange(10)}"
    operator = rng.randrange(300, 350)
    subscriber = f"0000{rng.randrange(1000):03d}"
    phone = rng.choice([f"+92 {operator} {subscriber}", f"0{operator}{subscriber}"])
    email = f"{first.lower()}.{last.lower()}{index}@example.com"
    salary = rng.randrange(30, 250) * 1000
    return [
        f"{first} {last}",
        cnic,
        phone,
        email,
        str(rng.randrange(18, 66)),
        rng.choice(CITIES),
        rng.choice(DEPARTMENTS),
        str(salary),
    ]


def build_rows(count: int, seed: int) -> list[list[str]]:
    rng = random.Random(seed)
    return [build_row(rng, index) for index in range(1, count + 1)]


# --- Writers ---
def write_csv(path: Path, rows: list[list[str]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(HEADER)
        writer.writerows(rows)


def write_workbook(path: Path, rows: list[list[str]]) -> None:
    from openpyxl import Workbook

    workbook = Workbook()
    students = workbook.active
    students.title = "Students"
    students.append(HEADER)
    for row in rows:
        students.append([int(cell) if cell.isdigit() and column in (4, 7) else cell
                         for column, cell in enumerate(row)])
    notes = workbook.create_sheet("Notes")
    notes.append(["Synthetic sample data. Every value is fake."])
    workbook.save(path)


# --- Command line ---
def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate synthetic PrivacyGuard sample data.")
    parser.add_argument("--rows", type=int, default=500)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "synthetic.csv")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    rows = build_rows(args.rows, args.seed)
    if args.output.suffix.lower() == ".xlsx":
        write_workbook(args.output, rows)
    else:
        write_csv(args.output, rows)
    print(f"Wrote {len(rows)} synthetic rows to {args.output}")


if __name__ == "__main__":
    main()
