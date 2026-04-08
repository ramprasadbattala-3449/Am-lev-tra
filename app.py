"""
Leave Tracker v3.0 — Flask Application
MSS Pharma Associates | Team Attendance & Roster Management
"""
from flask import Flask, render_template, request, jsonify, send_file
from datetime import datetime, date, timedelta
import json, os, csv, io, logging

app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

BASE_DIR  = os.path.dirname(os.path.abspath(__file__))
DATA_DIR  = os.environ.get("DATA_DIR", os.path.join(BASE_DIR, "data"))
DATA_FILE = os.path.join(DATA_DIR, "entries.json")

TEAM_MEMBERS = ["Ramprasad","Anil Kumar","Divya Sree","Kiran Rao","Sunita Mehta"]
WORK_MODES = {"office":"Office","wfh":"Work from Home","shift":"Shift Change","leave":"Planned Leave","sick":"Sick Leave","halfday":"Half Day","od":"On Duty (OD)"}
SHIFTS = {"morning":"Morning (6 AM - 2 PM)","general":"General (9 AM - 6 PM)","afternoon":"Afternoon (2 PM - 10 PM)","night":"Night (10 PM - 6 AM)"}
LEAVE_BALANCE = {m:{"casual":12,"sick":12,"earned":15,"comp":0} for m in TEAM_MEMBERS}

def load_entries():
    if os.path.exists(DATA_FILE):
        try:
            with open(DATA_FILE,"r",encoding="utf-8") as f:
                d=json.load(f)
                if isinstance(d,list): return d
        except Exception as e: logger.error("Load: %s",e)
    return _seed_data()

def save_entries(entries):
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp=DATA_FILE+".tmp"
    with open(tmp,"w",encoding="utf-8") as f: json.dump(entries,f,indent=2,default=str,ensure_ascii=False)
    os.replace(tmp,DATA_FILE)

def _seed_data():
    today=date.today()
    def dt(o=0): return str(today+timedelta(days=o))
    data=[
        {"from":dt(-14),"to":dt(-13),"name":"Anil Kumar","mode":"office","notes":"","shift":"","shiftReason":""},
        {"from":dt(-14),"to":dt(-11),"name":"Divya Sree","mode":"wfh","notes":"Remote sprint","shift":"","shiftReason":""},
        {"from":dt(-13),"to":dt(-11),"name":"Kiran Rao","mode":"leave","notes":"Family event","shift":"","shiftReason":""},
        {"from":dt(-12),"to":dt(-12),"name":"Sunita Mehta","mode":"sick","notes":"","shift":"","shiftReason":""},
        {"from":dt(-11),"to":dt(-9),"name":"Ramprasad","mode":"wfh","notes":"","shift":"","shiftReason":""},
        {"from":dt(-7),"to":dt(-7),"name":"Anil Kumar","mode":"shift","notes":"","shift":"night","shiftReason":"Covering Kiran"},
        {"from":dt(-6),"to":dt(-6),"name":"Divya Sree","mode":"shift","notes":"","shift":"morning","shiftReason":"Client call"},
        {"from":dt(-7),"to":dt(-5),"name":"Ramprasad","mode":"office","notes":"","shift":"","shiftReason":""},
        {"from":dt(-4),"to":dt(-3),"name":"Anil Kumar","mode":"leave","notes":"Wedding","shift":"","shiftReason":""},
        {"from":dt(-2),"to":dt(-2),"name":"Sunita Mehta","mode":"halfday","notes":"Doctor appt","shift":"","shiftReason":""},
        {"from":dt(0),"to":dt(2),"name":"Ramprasad","mode":"office","notes":"Q2 planning","shift":"","shiftReason":""},
        {"from":dt(0),"to":dt(0),"name":"Divya Sree","mode":"od","notes":"Client visit","shift":"","shiftReason":""},
    ]
    save_entries(data); return data

def count_weekdays(f,t):
    d,end,c=datetime.strptime(f,"%Y-%m-%d").date(),datetime.strptime(t,"%Y-%m-%d").date(),0
    while d<=end:
        if d.weekday()<5: c+=1
        d+=timedelta(days=1)
    return c

def expand_entry(e):
    d,end,days=datetime.strptime(e["from"],"%Y-%m-%d").date(),datetime.strptime(e["to"],"%Y-%m-%d").date(),[]
    while d<=end:
        if d.weekday()<5: days.append(str(d))
        d+=timedelta(days=1)
    return days

def build_tally(entries,month):
    tally={n:{m:0 for m in WORK_MODES} for n in TEAM_MEMBERS}
    for e in entries:
        for day in expand_entry(e):
            if day.startswith(month) and e.get("name") in tally:
                mode=e.get("mode","")
                if mode in tally[e["name"]]: tally[e["name"]][mode]+=1
    return tally

def available_months(n=6):
    today,months=date.today(),[]
    for i in range(n):
        d=date(today.year,today.month,1)-timedelta(days=30*i)
        months.append((d.strftime("%Y-%m"),d.strftime("%B %Y")))
    return months

def validate_entry(data):
    for f in ["from","to","name","mode"]:
        if not data.get(f): return f"'{f}' is required."
    try: datetime.strptime(data["from"],"%Y-%m-%d"); datetime.strptime(data["to"],"%Y-%m-%d")
    except: return "Invalid date format."
    if data["to"]<data["from"]: return "To date must be on or after From date."
    if data["name"] not in TEAM_MEMBERS: return f"Unknown member: {data['name']}."
    if data["mode"] not in WORK_MODES: return f"Invalid mode: {data['mode']}."
    if data["mode"]=="shift" and not data.get("shift"): return "Shift type required."
    return None

@app.route("/health")
def health(): return jsonify({"status":"ok","version":"3.0"})

@app.route("/")
def index():
    return render_template("index.html",team=TEAM_MEMBERS,modes=WORK_MODES,shifts=SHIFTS,months=available_months(),today=str(date.today()))

@app.route("/api/entries",methods=["GET"])
def get_entries():
    entries=load_entries(); month,name,limit=request.args.get("month",""),request.args.get("name",""),request.args.get("limit",type=int)
    if month: entries=[e for e in entries if e.get("from","").startswith(month) or e.get("to","").startswith(month)]
    if name:  entries=[e for e in entries if e.get("name")==name]
    result=[{**e,"days":count_weekdays(e["from"],e["to"])} for e in entries]
    return jsonify(result[:limit] if limit else result)

@app.route("/api/entries",methods=["POST"])
def add_entry():
    data=request.get_json(silent=True)
    if not data: return jsonify({"error":"JSON required."}),400
    err=validate_entry(data)
    if err: return jsonify({"error":err}),400
    entry={"from":data["from"],"to":data["to"],"name":data["name"],"mode":data["mode"],
           "notes":data.get("notes","").strip(),"shift":data.get("shift",""),
           "shiftReason":data.get("shiftReason","").strip(),
           "created_at":str(datetime.utcnow().replace(microsecond=0))}
    entries=load_entries(); entries.insert(0,entry); save_entries(entries)
    days=count_weekdays(entry["from"],entry["to"])
    return jsonify({"success":True,"days":days,"entry":entry}),201

@app.route("/api/entries/<int:idx>",methods=["PUT"])
def update_entry(idx):
    data=request.get_json(silent=True)
    if not data: return jsonify({"error":"JSON required."}),400
    entries=load_entries()
    if idx<0 or idx>=len(entries): return jsonify({"error":"Not found."}),404
    for f in ["from","to","name","mode","notes","shift","shiftReason"]:
        if f in data: entries[idx][f]=data[f]
    entries[idx]["updated_at"]=str(datetime.utcnow().replace(microsecond=0))
    err=validate_entry(entries[idx])
    if err: return jsonify({"error":err}),400
    save_entries(entries)
    return jsonify({"success":True,"entry":entries[idx]})

@app.route("/api/entries/<int:idx>",methods=["DELETE"])
def delete_entry(idx):
    entries=load_entries()
    if idx<0 or idx>=len(entries): return jsonify({"error":"Not found."}),404
    removed=entries.pop(idx); save_entries(entries)
    return jsonify({"success":True,"removed":removed})

@app.route("/api/summary",methods=["GET"])
def summary():
    month=request.args.get("month",date.today().strftime("%Y-%m"))
    entries=load_entries(); tally=build_tally(entries,month)
    totals={m:0 for m in WORK_MODES}
    for pd in tally.values():
        for k,v in pd.items(): totals[k]+=v
    persons=[]
    for name in TEAM_MEMBERS:
        r=tally[name]; total=sum(r.values()) or 1
        persons.append({"name":name,"initials":"".join(w[0] for w in name.split())[:2].upper(),
            **r,"total":sum(r.values()),"wfh_pct":round(r["wfh"]/total*100),
            "leave_balance":LEAVE_BALANCE.get(name,{})})
    return jsonify({"month":month,"totals":totals,"grand_total":sum(totals.values()),"persons":persons})

@app.route("/api/summary/trend",methods=["GET"])
def summary_trend():
    n=min(int(request.args.get("months",6)),12); entries=load_entries(); result=[]
    for val,label in available_months(n):
        tally=build_tally(entries,val); totals={m:0 for m in WORK_MODES}
        for p in tally.values():
            for k,v in p.items(): totals[k]+=v
        result.append({"month":val,"label":label,**totals})
    result.reverse(); return jsonify(result)

@app.route("/api/calendar",methods=["GET"])
def calendar_view():
    month=request.args.get("month",date.today().strftime("%Y-%m"))
    entries=load_entries(); cal={}
    for e in entries:
        for day in expand_entry(e):
            if day.startswith(month):
                cal.setdefault(day,[]).append({"name":e["name"],"mode":e["mode"],"shift":e.get("shift","")})
    return jsonify(cal)

@app.route("/api/export/csv",methods=["GET"])
def export_csv():
    month=request.args.get("month",date.today().strftime("%Y-%m"))
    entries=load_entries(); tally=build_tally(entries,month)
    out=io.StringIO(); w=csv.writer(out)
    w.writerow(["Employee","Office","WFH","Shift","Leave","Sick","Half Day","OD","Total","WFH%"])
    for name in TEAM_MEMBERS:
        r=tally[name]; total=sum(r.values()) or 1
        w.writerow([name,r["office"],r["wfh"],r["shift"],r["leave"],r["sick"],r.get("halfday",0),r.get("od",0),sum(r.values()),f"{round(r['wfh']/total*100)}%"])
    out.seek(0)
    return send_file(io.BytesIO(out.getvalue().encode("utf-8-sig")),mimetype="text/csv",as_attachment=True,download_name=f"leave_tracker_{month}.csv")

@app.route("/api/export/json",methods=["GET"])
def export_json_file():
    month=request.args.get("month",""); entries=load_entries()
    if month: entries=[e for e in entries if e.get("from","").startswith(month) or e.get("to","").startswith(month)]
    payload=json.dumps(entries,indent=2,default=str,ensure_ascii=False); suffix=f"_{month}" if month else ""
    return send_file(io.BytesIO(payload.encode("utf-8")),mimetype="application/json",as_attachment=True,download_name=f"entries{suffix}.json")

@app.route("/api/team",methods=["GET"])
def get_team(): return jsonify(TEAM_MEMBERS)

@app.route("/api/team",methods=["POST"])
def add_member():
    data=request.get_json(silent=True) or {}; name=data.get("name","").strip()
    if not name: return jsonify({"error":"Name required."}),400
    if name in TEAM_MEMBERS: return jsonify({"error":"Already exists."}),400
    TEAM_MEMBERS.append(name); LEAVE_BALANCE[name]={"casual":12,"sick":12,"earned":15,"comp":0}
    return jsonify({"success":True,"team":TEAM_MEMBERS}),201

@app.route("/api/config",methods=["GET"])
def get_config():
    return jsonify({"team":TEAM_MEMBERS,"modes":WORK_MODES,"shifts":SHIFTS,
        "months":[{"value":v,"label":l} for v,l in available_months()],"today":str(date.today())})

@app.errorhandler(404)
def not_found(e): return jsonify({"error":"Not found.","code":404}),404
@app.errorhandler(500)
def server_error(e): return jsonify({"error":"Server error.","code":500}),500

if __name__=="__main__":
    os.makedirs(DATA_DIR,exist_ok=True)
    port=int(os.environ.get("PORT",5000))
    debug=os.environ.get("FLASK_ENV","development")=="development"
    app.run(debug=debug,host="0.0.0.0",port=port)
