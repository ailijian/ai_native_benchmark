"""Recompute V01 diagnostics and evaluation 1.1 statistics from public records."""
import argparse
from collections import Counter
import json
from pathlib import Path
from statistics import mean, median, stdev

from evaluate_v11 import TERMINAL_STATUSES, digest, identity, validate_score, verify_inputs, write_json

ROOT = Path(__file__).resolve().parents[1]
V = ROOT/"results/V01"
OUT = V/"evaluation-v1.1"
PLAN = ROOT/"judges/V01-v1.1/plan.json"
DIMENSIONS = ("pelican", "bicycle", "riding", "composition", "creativity")


def read(path):
    return json.loads(path.read_text())


def avg(values):
    return round(mean(values), 4) if values else None


def dist(values):
    return {"n": len(values), "mean": avg(values), "median": median(values) if values else None,
            "range": [min(values), max(values)] if values else None,
            "sample_sd": round(stdev(values), 4) if len(values)>1 else None,
            "histogram": dict(sorted(Counter(values).items()))}


def score_dist(scores):
    totals = [sum(s) for s in scores]
    return {"total": dist(totals), "perfect_n": totals.count(100),
            "perfect_fraction": avg([int(v==100) for v in totals]),
            "task": dist([sum(s[:3]) for s in scores]), "design": dist([sum(s[3:]) for s in scores]),
            "dimensions": {k: {**dist(v), "at_least_15": sum(s>=15 for s in v), "at_20": v.count(20)}
                           for k, v in zip(DIMENSIONS, (list(v) for v in zip(*scores)))}}


def load_history():
    records = [read(p) for p in sorted(V.glob("run-*/result.json"))]
    if len(records)!=60 or len({r["id"] for r in records})!=60:
        raise ValueError("unexpected historical sample count")
    freeze = read(ROOT/"benchmarks/V01-pelican/freeze.json")
    for fname, h in freeze["file_sha256"].items():
        if digest((ROOT/fname).read_bytes())!=h:
            raise ValueError("historical freeze changed: "+fname)
    for r in records:
        if r["technical"]["status"] == "passed":
            for name,key in (("pelican.svg","svg_sha256"),("render.png","png_sha256")):
                if digest((V/r["id"]/name).read_bytes()) != r["technical"][key]:
                    raise ValueError("historic asset hash mismatch")
    return records


def old_scores(r):
    return {j["judge"]: j["scores"] for j in r["visual"]["reviews"] if j["status"]=="scored"}


def group_name(r):
    return r["config"]+"/"+r["workflow"]


def partitions(records):
    return {"all": records, **{k:[r for r in records if group_name(r)==k]
            for k in sorted({group_name(r) for r in records})}}


def diagnosis(records):
    models = ("gpt-6-astra", "Qwen3.8-Max")
    groups = {}
    for key, rs in partitions(records).items():
        paired = [r for r in rs if len(old_scores(r))==2]
        groups[key] = {"planned": len(rs), "valid":sum(r["status"]=="valid_delivery" for r in rs),
                       "technical_pass":sum(r["technical"]["status"]=="passed" for r in rs),
                       "individual":{}, "on_paired":{}}
        for m in models:
            groups[key]["individual"][m] = score_dist([old_scores(r)[m] for r in rs if m in old_scores(r)])
            groups[key]["on_paired"][m] = score_dist([old_scores(r)[m] for r in paired])
    differences=[]
    for r in records:
        v=old_scores(r)
        if len(v)==2:
            g,q=(v[m] for m in models)
            delta=[b-a for a,b in zip(g,q)]
            differences.append({"item":r["id"],"qwen_minus_gpt":sum(delta),"dimension_delta":delta,
                                "flag":abs(sum(delta))>15 or max(map(abs,delta))>=10,
                                "evidence":r["id"]+"/result.json"})
    return {"version":"V01-Agent/1.0","groups":groups,"paired_gaps":differences,
            "qwen_minus_gpt":dist([p["qwen_minus_gpt"] for p in differences]),
            "block_coverage":[{"block":b,"planned":12,"passed":sum(r["technical"]["status"]=="passed" for r in rs),
                               "gpt":sum(models[0] in old_scores(r) for r in rs),"paired":sum(len(old_scores(r))==2 for r in rs)}
                              for b in range(1,6) for rs in [[r for r in records if r["block"]==b]]],
            "outcomes":dict(Counter(r["status"] for r in records)),
            "failures":[{"id":r["id"],"status":r["status"],"reason":r["reason"]} for r in records if r["status"]!="valid_delivery"]}


def validate_ledger(plan, stage, ledger):
    jobs={r["alias"]:r for r in plan[stage]}
    seen=set()
    slots=set()
    panels={}
    sessions=set()
    for row in ledger:
        j=jobs[row["alias"]]; sig=identity(j,plan["protocol_sha256"],row["judge"])
        if sig != row["key"] or sig in seen or row["protocol"]!=plan["protocol_sha256"]:
            raise ValueError("duplicate or incorrect evaluation identity")
        seen.add(sig)
        model=row["judge"]["model"]
        slot=(row["alias"],model)
        if slot in slots or panels.setdefault(model,row["judge"])!=row["judge"]:
            raise ValueError("mixed judge configuration or repeated judgment")
        slots.add(slot)
        for field in ("item","purpose","repeat","image_sha256"):
            if row[field]!=j[field]: raise ValueError("manifest mismatch: "+field)
        if row["status"] not in TERMINAL_STATUSES | {"in_progress", "not_started"}:
            raise ValueError("invalid evaluation status")
        if row["status"]=="scored":
            session=row.get("session_fingerprint")
            if not isinstance(session,str) or len(session)!=64 or session in sessions:
                raise ValueError("missing or repeated independent session")
            sessions.add(session)
            if stage=="formal" and row.get("client_cli_version")!=row["judge"]["cli"]:
                raise ValueError("incorrect scoring client")
            validate_score(row["score"],row["alias"])
            if (row["client_model"]!=row["judge"]["model"] or row["client_effort"]!=row["judge"]["effort"]
                    or row["attachment_sha256"]!=j["image_sha256"] or row["tool_calls"]!=0):
                raise ValueError("unverified judge identity or attachment")
            expected=(ROOT/"judges/V01-v1.1/request.txt").read_text().replace("{alias}", j["alias"]).replace(
                "{rubric}", (ROOT/"judges/V01-v1.1/rubric.md").read_text()).replace(
                "{task}", (ROOT/"benchmarks/V01-pelican/prompt.txt").read_text())
            if row["request_sha256"]!=digest(expected.encode()):raise ValueError("request fingerprint mismatch")
    models={r["judge"]["model"] for r in ledger}
    if not models or len(seen)!=len(jobs)*len(models):
        raise ValueError("unaccounted scheduled evaluations")


def qualification(plan, ledger):
    validate_ledger(plan,"calibration",ledger)
    result=[]
    for m in sorted({r["judge"]["model"] for r in ledger}):
        records=[r for r in ledger if r["judge"]["model"]==m]
        scores={(r["item"],r["repeat"]):r["score"] for r in records if r["status"]=="scored"}
        absence=[]; contradictions=[]; uncertain=[]; contrasts=[]; repeats=[]
        for item, facts in plan["expected"].items():
            s=scores.get((item,0),{})
            correct=bool(s) and all(s["scores"][d]==0 for d in facts["zero_dimensions"])
            correct=correct and s["theme"]==facts["theme"] and all(s["facts"][k]==v for k,v in facts.items() if k not in ("theme","zero_dimensions"))
            absence.append({"item":item,"pass":correct})
        for (item,repeat),s in scores.items():
            for key,expected in plan["fact_checks"].get(item,{}).items():
                actual=s["facts"][key]
                if actual!=expected:
                    row={"item":item,"repeat":repeat,"field":key,"expected":expected,"reported":actual}
                    (uncertain if actual is None or actual=="uncertain" else contradictions).append(row)
        for high,low,d in plan["contrasts"]:
            a,b=(scores.get((k,0)) for k in (high,low))
            va=a["scores"][d] if a else None;vb=b["scores"][d] if b else None
            contrasts.append({"better":high,"altered":low,"dimension":DIMENSIONS[d],"values":[va,vb],
                              "pass":va is not None and vb is not None and va>vb})
        for k in plan["repeats"]:
            a,b=(scores.get((k,i)) for i in (0,1))
            delta=[y-x for x,y in zip(a["scores"],b["scores"])] if a and b else None
            repeats.append({"item":k,"dimension_delta":delta,"total_delta":sum(delta) if delta else None,
                            "pass":delta is not None and abs(sum(delta))<=10 and max(map(abs,delta))<=5})
        result.append({"model":m,"planned":len(records),"scored":len(scores),"absence":absence,
                       "contrasts":contrasts,"repeats":repeats,"contradictions":contradictions,
                       "uncertain_controls":uncertain,"numerical_pass":len(scores)==len(records) and
                       all(x["pass"] for x in absence) and sum(x["pass"] for x in contrasts)>=3 and
                       sum(x["pass"] for x in repeats)>=3 and len({(x["item"],x["repeat"]) for x in contradictions})<2})
    return result


def new_statistics(history, plan, ledger):
    validate_ledger(plan,"formal",ledger)
    expected={r["id"]:r for r in history if r["technical"]["status"]=="passed"}
    if len(plan["formal"])!=len(expected) or {j["item"] for j in plan["formal"]}!=set(expected):
        raise ValueError("formal schedule differs from historical image cohort")
    for j in plan["formal"]:
        r=expected[j["item"]]
        cohort="primary" if r["status"]=="valid_delivery" else "supplement"
        if (j["purpose"]!=cohort or j["repeat"]!=0 or
                j["image_sha256"]!=r["technical"]["png_sha256"] or
                j["image"]!=f"results/V01/{r['id']}/render.png"):
            raise ValueError("incorrect formal artwork or cohort: "+r["id"])
    freeze=read(OUT/"formal-freeze.json")
    probes=read(OUT/"preflight.json")["probes"]
    qualified={j["model"] for j in read(OUT/"qualification.json")["judges"] if j["qualified"]}
    for judge in freeze["authorized_panel"]:
        if judge["model"] not in qualified or not any(
            p["status"]=="passed" and p["client_model"]==judge["model"] and
            p["cli"]==judge["cli"] and p["requested_effort"]==p["client_effort"]==judge["effort"]
            for p in probes
        ):
            raise ValueError("frozen judge lacks a matching successful probe or qualification")
    if (freeze["plan_sha256"]!=digest(PLAN.read_bytes()) or
            freeze["protocol_sha256"]!=plan["protocol_sha256"] or
            any(r.get("start_utc",freeze["frozen_utc"]) < freeze["frozen_utc"] for r in ledger) or
            freeze["qualification_sha256"]!=digest((OUT/"qualification.json").read_bytes()) or
            any(r["judge"] not in freeze["authorized_panel"] for r in ledger) or
            {r["judge"]["model"] for r in ledger}!={j["model"] for j in freeze["authorized_panel"]}):
        raise ValueError("formal evaluation differs from frozen panel")
    pool={r["id"]:{} for r in history}
    models=sorted({r["judge"]["model"] for r in ledger})
    for row in ledger:
        pool[row["item"]][row["judge"]["model"]]=row
    items={}
    for r in history:
        reviews=pool[r["id"]]
        good=[j["score"] for j in reviews.values() if j["status"]=="scored"]
        paired=None
        if len(good)==2:
            a,b=good
            dims=[(x+y)/2 for x,y in zip(a["scores"],b["scores"])]
            disagreements=[DIMENSIONS[i] for i,(x,y) in enumerate(zip(a["scores"],b["scores"])) if abs(x-y)>=10]
            facts=[k for k in a["facts"] if a["facts"][k]!=b["facts"][k]]
            opposed=[k for k in facts if ({a["facts"][k], b["facts"][k]} in
                    ({"visible","absent"},{"present","absent"}) or
                    (k=="complete_wheels" and a["facts"][k] is not None and b["facts"][k] is not None))]
            paired={"scores":dims,"task":sum(dims[:3]),"design":sum(dims[3:]),"total":sum(dims),
                    "themes":{m:reviews[m]["score"]["theme"] for m in models},"major_dimensions":disagreements,
                    "fact_differences":facts,"opposed_facts":opposed,"flag":bool(disagreements) or a["theme"]!=b["theme"] or abs(a["total"]-b["total"])>15}
        items[r["id"]]={"cohort":next((v["purpose"] for v in reviews.values()),"ineligible"),
                        "status":{m:v["status"] for m,v in reviews.items()},"paired":paired}
    groups={}
    for k,rs in partitions(history).items():
        groups[k]={"started":len(rs),"valid":sum(r["status"]=="valid_delivery" for r in rs),
                   "cost_all_attempts":{"seconds":dist([r["elapsed_seconds"] for r in rs]),
                    **{u:dist([r["usage"][u] for r in rs if r["usage"].get(u) is not None]) for u in ("input_tokens","output_tokens","credits")}}}
        for cohort in ("primary","supplement"):
            ids=[r["id"] for r in rs if items[r["id"]]["cohort"]==cohort]
            pairs=[items[i]["paired"] for i in ids if items[i]["paired"]]
            groups[k][cohort]={"eligible":len(ids),"paired":score_dist([p["scores"] for p in pairs]),
               "individual":{m:score_dist([pool[i][m]["score"]["scores"] for i in ids if pool[i][m]["status"]=="scored"]) for m in models},
               "theme":{m:dict(Counter(pool[i][m]["score"]["theme"] for i in ids if pool[i][m]["status"]=="scored")) for m in models},
               "flagged":sum(p["flag"] for p in pairs)}
    ballot=read(V/"human-preferences.json");hashmap={r["technical"].get("png_sha256"):r["id"] for r in history if r["technical"]["status"]=="passed"}
    prefs=[]
    for row in ballot["responses"]:
        ids=[hashmap[digest((V/"blind"/(row[k]+".png")).read_bytes())] for k in ("left","right")]
        p=[items[k]["paired"] for k in ids]
        vals=[v["total"] if v else None for v in p]
        direction=None if None in vals else "tie" if vals[0]==vals[1] else ("left" if vals[0]>vals[1] else "right")
        prefs.append({"pair":row["pair"],"human":row["preference"],"v1_0_higher":row["ai_higher_side"],
                      "v1_1_values":vals,"v1_1_higher":direction})
    panel={}
    for cohort in ("primary","supplement"):
        pairs=[(pool[i][models[0]]["score"],pool[i][models[1]]["score"])
               for i,v in items.items() if v["cohort"]==cohort and v["paired"]]
        panel[cohort]={"difference_order":models[1]+" minus "+models[0],
                       "total_difference":dist([b["total"]-a["total"] for a,b in pairs]),
                       "absolute_difference":dist([abs(b["total"]-a["total"]) for a,b in pairs]),
                       "theme_disagreements":sum(a["theme"]!=b["theme"] for a,b in pairs),
                       "fact_differences":dict(Counter(k for v in items.values() if v["cohort"]==cohort
                            and v["paired"] for k in v["paired"]["fact_differences"])),
                       "opposed_facts":dict(Counter(k for v in items.values() if v["cohort"]==cohort
                            and v["paired"] for k in v["paired"]["opposed_facts"]))}
    matched={}
    for name,rs in (("primary", [r for r in history if r["status"]=="valid_delivery"]),
                    ("old_paired",[r for r in history if len(old_scores(r))==2])):
        comparable=[r for r in rs if items[r["id"]]["paired"]]
        old=[old_scores(r) for r in comparable]
        matched[name]={"eligible":len(rs),"complete":len(comparable),
                       "astra_v10":dist([sum(v["gpt-6-astra"]) for v in old]),
                       "astra_v11":dist([pool[r["id"]]["gpt-6-astra"]["score"]["total"] for r in comparable]),
                       "v11_panel":dist([items[r["id"]]["paired"]["total"] for r in comparable])}
        if name=="old_paired":
            matched[name]["v10_panel"]=dist([mean(sum(score) for score in v.values()) for v in old])
    return {"items":items,"groups":groups,"human":prefs,"panel":panel,"matched":matched,"block_coverage":[
            {"block":b,"eligible":sum(items[r["id"]]["cohort"]=="primary" for r in history if r["block"]==b),
             "primary_paired":sum(bool(items[r["id"]]["paired"]) and items[r["id"]]["cohort"]=="primary" for r in history if r["block"]==b)}
            for b in range(1,6)]}


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check",action="store_true")
    args=ap.parse_args()
    plan=read(PLAN);verify_inputs(ROOT,plan)
    history=load_history()
    outputs={"diagnosis.json":diagnosis(history)}
    if (OUT/"calibration-reviews.json").exists():
        outputs["calibration-checks.json"]=qualification(plan,read(OUT/"calibration-reviews.json"))
    if (OUT/"formal-reviews.json").exists():
        formal=read(OUT/"formal-reviews.json")
        calibration=read(OUT/"calibration-reviews.json")
        sessions=[r["session_fingerprint"] for r in calibration+formal if r["status"]=="scored"]
        if len(sessions)!=len(set(sessions)):
            raise ValueError("judge sessions reused across phases")
        approved={r["model"]:r for r in read(OUT/"qualification.json")["judges"]}
        for derived in outputs["calibration-checks.json"]:
            decision=approved[derived["model"]]
            if any(decision.get(k)!=v for k,v in derived.items()):
                raise ValueError("calibration facts differ from recorded qualification")
        outputs["statistics.json"]=new_statistics(history,plan,formal)
    for n,value in outputs.items():
        if args.check:
            if read(OUT/n)!=json.loads(json.dumps(value)):raise SystemExit("difference: "+n)
        else:write_json(OUT/n,value)
    print("Verified" if args.check else "Generated",", ".join(outputs))


if __name__=="__main__":
    main()
