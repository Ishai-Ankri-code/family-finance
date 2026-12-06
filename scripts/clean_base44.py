"""Normalize the Base44 exports into clean JSON for seeding the new site.

Nothing is deleted: suspicious rows are kept and flagged so they can be reviewed.
Usage: python3 -I clean_base44.py <raw_dir> <out_dir>
"""
import json
import re
import sys
from pathlib import Path

import pandas as pd

RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)

OWNER = {"yishai": "ishai", "noaa": "noa", "shared": "shared"}

# Synonym categories -> canonical name
CATEGORY_MERGE = {
    "בילויים": "הופעות ובילויים",
    "מזון וסופר": "קניות מזון בסופר",
    "בריאות": "בריאות ותרופות",
    "שונות": "אחר",
    "קניות": "אחר",
    "חשבונות": "אחר",
}
# Transfers into own savings/investments are not consumption
SAVINGS_CATEGORIES = {"השקעות", "העברה לחשבון חסכון", "מור גמל ופנסיה", "העברה לקופות גמל"}

# Strip anything that looks like an ID / account number before it reaches a web DB
SENSITIVE = re.compile(r"(ת\.?ז\.?|מספר חשבון)[:\s]*\d+")


def scrub(text):
    if not isinstance(text, str):
        return None
    t = SENSITIVE.sub("[הוסר]", text).strip()
    return t or None


def fix_date(d):
    """Base44 stored some dates as YYYY-DD-MM. Return ISO date or None."""
    if not isinstance(d, str):
        return None
    y, a, b = d.split("-")
    if int(a) > 12:  # swapped day/month
        a, b = b, a
    return f"{y}-{a}-{b}"


# ---------- Expenses ----------
e = pd.read_csv(RAW / "MonthlyExpense_export.csv")
e["flags"] = [[] for _ in range(len(e))]
e["date"] = e.expense_date.map(fix_date)

bad_month = ~e.month.str.match(r"^20(2[4-9])-\d\d$", na=False)
for i in e[bad_month].index:
    if isinstance(e.at[i, "date"], str):
        e.at[i, "month"] = e.at[i, "date"][:7]
        e.at[i, "flags"].append("month_fixed_from_date")
    elif e.at[i, "month"] == "2021-03":
        e.at[i, "month"] = "2026-03"  # came from the 03-26 CAL statement
        e.at[i, "flags"].append("month_fixed_from_statement")

e["category"] = e.expense_category.replace(CATEGORY_MERGE)
e.loc[e.category.isin(SAVINGS_CATEGORIES), "expense_type"] = "savings"

# Confirmed by Ishai (2026-12-06): Feb-2026 rent rows are all real.
# 21,000 = refundable apartment deposit (an asset, not consumption); 2 x 10,500 = two months paid together.
deposit = (e.month == "2026-02") & (e.expense_category == "שכר דירה") & (e.amount == 21000)
e.loc[deposit, "category"] = "פיקדון דירה"
e.loc[deposit, "expense_type"] = "savings"

merchant = e.notes.fillna("").str.split("|").str[0].str.strip()
key = [e.owner, e.month, e.amount, merchant]
dup_any = pd.Series(list(zip(*key))).duplicated(keep="first").values
cross_doc = (
    e.assign(_m=merchant)
    .groupby(["owner", "month", "amount", "_m"])
    .upload_document_id.transform(lambda s: s.fillna("none").nunique() > 1)
)
for i in e.index:
    if dup_any[i]:
        e.at[i, "flags"].append("possible_duplicate_cross_upload" if cross_doc[i] else "possible_duplicate")

expenses = [
    {
        "id": r.id,
        "owner": OWNER[r.owner],
        "month": r.month,
        "date": r.date if isinstance(r.date, str) else None,
        "category": r.category,
        "type": r.expense_type if isinstance(r.expense_type, str) else "variable_luxury",
        "amount": round(float(r.amount), 2),
        "description": scrub(r.notes),
        "source": "base44",
        "flags": r.flags,
    }
    for r in e.itertuples()
]

# ---------- Income ----------
inc = pd.read_csv(RAW / "MonthlyIncome_export.csv")
income = [
    {
        "id": r.id,
        "owner": OWNER[r.person],
        "month": r.month,
        "category": r.income_category,
        "amount": round(float(r.amount), 2),
        "is_transfer": r.income_category in ("העברה בין חשבונות",),
        "source": "base44",
    }
    for r in inc.itertuples()
    if r.amount != 0
]

# ---------- Noa's business ----------
bf = pd.read_csv(RAW / "BusinessFinance_export.csv")
business = [
    {"id": r.id, "month": r.month, "kind": r.type, "category": r.category, "amount": round(float(r.amount), 2)}
    for r in bf.itertuples()
]
tax = pd.read_csv(RAW / "TaxInsurance_export.csv")
business_tax = [
    {"id": r.id, "month": r.month, "category": r.category, "amount": round(float(r.amount), 2)}
    for r in tax.itertuples()
]
ps = pd.read_csv(RAW / "PatientStats_export.csv").sort_values("updated_date").groupby("month").tail(1)
business_stats = [
    {"month": r.month, "treatments": int(r.total_treatments), "new_patients": int(r.new_patients)}
    for r in ps.sort_values("month").itertuples()
]

# ---------- Balances (snapshots) ----------
s = pd.read_csv(RAW / "Saving_export.csv")
# Confirmed by Ishai: the Feb-2026 One Zero securities row of 183,282.04 is a stale copy of January's.
s = s[s.id != "698d9e878793bf6499045e2d"]
balances = [
    {
        "id": r.id,
        "owner": OWNER[r.owner],
        "account": r.name,
        "institution": r.institution,
        "type": r.type,
        "as_of": r.sample_date,
        "amount": round(float(r.current_amount), 2),
        "monthly_deposit": float(r.monthly_deposit) if pd.notna(r.monthly_deposit) else 0,
        "note": scrub(r.notes),
    }
    for r in s.itertuples()
]

# ---------- Assets ----------
re_ = pd.read_csv(RAW / "RealEstate_export.csv")
veh = pd.read_csv(RAW / "Vehicle_export.csv")
assets = [
    {
        "id": r.id, "kind": "real_estate", "owner": OWNER[r.owner], "name": r.name,
        "purchase_date": r.purchase_date, "purchase_price": float(r.purchase_price),
        "value": float(r.current_value), "debt": float(r.mortgage_balance),
        "monthly_income": float(r.rental_income),
    }
    for r in re_.itertuples()
] + [
    {
        "id": r.id, "kind": "vehicle", "owner": OWNER[r.owner], "name": r.name,
        "purchase_date": r.purchase_date, "purchase_price": float(r.purchase_price),
        "value": float(r.current_value), "debt": float(r.loan_balance), "monthly_income": 0,
    }
    for r in veh.itertuples()
]

# ---------- Goals ----------
g = pd.read_csv(RAW / "ExpenseCategoryGoal_export.csv").drop_duplicates(["category", "goal_amount", "goal_period"])
PER_MONTH = {"monthly": 1, "bimonthly": 2, "quarterly": 3, "yearly": 12}
goals = [
    {
        "category": CATEGORY_MERGE.get(r.category, r.category),
        "amount": float(r.goal_amount),
        "period": r.goal_period,
        "monthly_equivalent": round(float(r.goal_amount) / PER_MONTH[r.goal_period], 2),
    }
    for r in g.itertuples()
]

data = dict(expenses=expenses, income=income, business=business, business_tax=business_tax,
            business_stats=business_stats, balances=balances, assets=assets, goals=goals)
for name, rows in data.items():
    (OUT / f"{name}.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1))
    print(f"{name}: {len(rows)}")

flagged = [x for x in expenses if x["flags"]]
summary = {}
for x in flagged:
    for f in x["flags"]:
        summary.setdefault(f, [0, 0.0])
        summary[f][0] += 1
        summary[f][1] += x["amount"]
print("flags:", {k: (n, round(v)) for k, (n, v) in summary.items()})
