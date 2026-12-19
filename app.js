(() => {
  "use strict";

  const FRAUD_PRESETS = {
    clean: {
      label: "Verified Asset Carrier",
      age: 54, units: 32, oos: 14.5, coi: "verified",
      contact: false, webmail: false, bank: false, virtual: false, gps: false, below: false
    },
    warn: {
      label: "Recent Authority Change",
      age: 7, units: 3, oos: 24.0, coi: "pending",
      contact: true, webmail: false, bank: false, virtual: false, gps: false, below: true
    },
    fail: {
      label: "High-Risk Double Broker",
      age: 2, units: 1, oos: 34.0, coi: "mismatch",
      contact: true, webmail: true, bank: true, virtual: true, gps: true, below: true
    }
  };

  const EDI_SAMPLES = {
    "204": "ISA*00*          *00*          *ZZ*SHIPPER01      *02*CARRIER01      *261219*0815*U*00401*000000104*0*P*:~GS*SM*SHIPPER01*CARRIER01*20261219*0815*104*X*004010~ST*204*0001~B2**SCAC**SHP-2026-8841**PP~B2A*00*LT~L11*PO-99421*PO~N1*SH*MIDWEST COLD STORAGE~N3*1200 INDUSTRIAL BLVD~N4*FOREST CITY*IA*50436*US~N1*CN*REGIONAL DISTRIBUTION HUB~N4*MINNEAPOLIS*MN*55401*US~L3*41800*G***185000****1420*E~SE*11*0001~GE*1*104~IEA*1*000000104~",
    "214": "ISA*00*          *00*          *02*CARRIER01      *ZZ*SHIPPER01      *261219*1430*U*00401*000000214*0*P*:~GS*QM*CARRIER01*SHIPPER01*20261219*1430*214*X*004010~ST*214*0002~B10*PRO-77410*SHP-2026-8841*SCAC~L11*DET-2HR*CR~N1*CN*REGIONAL DISTRIBUTION HUB~AT7*X1*NS***20261219*1412*CT~MS1*MINNEAPOLIS*MN*US~MS2*SCAC*TRL53104*TF~SE*8*0002~GE*1*214~IEA*1*000000214~",
    "210": "ISA*00*          *00*          *02*CARRIER01      *ZZ*SHIPPER01      *261219*1805*U*00401*000000210*0*P*:~GS*IM*CARRIER01*SHIPPER01*20261219*1805*210*X*004010~ST*210*0003~B3**INV-2026-4410*SHP-2026-8841*PP**20261219*226500****SCAC~N1*BT*SHIPPER ACCOUNTS PAYABLE~L0*1***41800*G~L1*1*1850*FR*185000****LH~L1*2*240*FR*24000****FUE~L1*3*175*FR*17500****DET~L3*41800*G***226500~SE*9*0003~GE*1*210~IEA*1*000000210~"
  };

  const SEG_MEANINGS = {
    ISA: "Interchange Control Header (sender/receiver IDs, version)",
    GS: "Functional Group Header (SM=204, QM=214, IM=210)",
    ST: "Transaction Set Header (type & control number)",
    B2: "Beginning Segment for 204 Motor Carrier Load Tender",
    B2A: "Set Purpose (00=Original, 01=Cancel, 04=Change)",
    B10: "Beginning Segment for 214 Shipment Status",
    B3: "Beginning Segment for 210 Freight Invoice & Total Amount",
    L11: "Business Reference / PO / BOL / Detention Reference",
    N1: "Party Identification (SH=Shipper, CN=Consignee, BT=Bill-To)",
    N3: "Facility Street Address",
    N4: "City, State, Postal Code & Country",
    AT7: "Shipment Status Details (X1=Arrived, D1=Delivered, Date/Time)",
    MS1: "Equipment Location (City, State)",
    MS2: "Equipment / Trailer Owner & Unit Number",
    L0: "Line Item Quantity & Weight",
    L1: "Rate & Charge Detail (LH=Linehaul, FUE=Fuel, DET=Detention)",
    L3: "Total Weight & Charges Summary",
    SE: "Transaction Set Trailer (segment count check)",
    GE: "Functional Group Trailer",
    IEA: "Interchange Control Trailer"
  };

  const TX_LABELS = {
    "204": "204 (Motor Carrier Load Tender)",
    "214": "214 (Shipment Status Message)",
    "210": "210 (Motor Carrier Freight Invoice)",
    "990": "990 (Response to Load Tender)",
    "322": "322 (Intermodal Terminal Gate Move)"
  };

  function scoreFraud(announce) {
    const age = parseFloat(document.getElementById("f-age").value) || 0;
    const units = parseFloat(document.getElementById("f-units").value) || 0;
    const oos = parseFloat(document.getElementById("f-oos").value) || 0;
    const coi = document.getElementById("f-coi").value;

    let risk = 0;
    const flags = [];

    if (age < 3) { risk += 22; flags.push("Authority under 3 months old (+22 risk): elevated cargo theft / double-brokering profile."); }
    else if (age < 12) { risk += 10; flags.push("Authority under 12 months old (+10 risk): require supervisor verification."); }

    if (units <= 1) { risk += 12; flags.push("Single-unit or zero-unit FMCSA fleet count (+12 risk): verify truck VIN and driver license."); }
    if (oos > 25) { risk += 10; flags.push("Vehicle OOS rate above 25% (+10 risk): elevated safety and service-failure exposure."); }
    else if (oos > 20) { risk += 5; flags.push("Vehicle OOS rate slightly above national benchmark (+5 risk)."); }

    if (coi === "mismatch") { risk += 25; flags.push("COI producer mismatch or coverage gap (+25 risk): hard compliance hold required."); }
    else if (coi === "pending") { risk += 12; flags.push("COI not yet verified directly with insurance producer (+12 risk)."); }

    if (document.getElementById("c-contact").checked) { risk += 15; flags.push("FMCSA contact/address changed within 90 days (+15 risk): hijacked MC indicator."); }
    if (document.getElementById("c-webmail").checked) { risk += 12; flags.push("Free webmail or domain mismatch (+12 risk): validate identity via FMCSA phone callback."); }
    if (document.getElementById("c-bank").checked) { risk += 18; flags.push("Unverified bank/factoring remittance change (+18 risk): hold payment and call verified AP contact."); }
    if (document.getElementById("c-virtual").checked) { risk += 10; flags.push("Virtual mailbox or shared multi-MC address (+10 risk): check chameleon-carrier linkage."); }
    if (document.getElementById("c-gps-refuse").checked) { risk += 12; flags.push("Refusal of ELD/app-less GPS tracking check-in (+12 risk): high double-brokering red flag."); }
    if (document.getElementById("c-below-mkt").checked) { risk += 8; flags.push("Rate >20% below lane market (+8 risk): common bait tactic in double-brokering schemes."); }

    risk = Math.min(100, Math.max(0, Math.round(risk)));
    document.getElementById("fraud-score").textContent = String(risk);

    const verdictEl = document.getElementById("fraud-verdict");
    const summaryEl = document.getElementById("fraud-summary");
    verdictEl.className = "verdict";
    if (risk >= 55) {
      verdictEl.classList.add("fail");
      verdictEl.textContent = "FAIL: Hard Compliance Hold (Do Not Tender)";
      summaryEl.textContent = "Severe fraud/double-brokering risk. Block load tender and escalate to compliance team.";
    } else if (risk >= 25) {
      verdictEl.classList.add("warn");
      verdictEl.textContent = "WARN: Manual Callback & COI Audit Required";
      summaryEl.textContent = "Moderate risk signals present. Verify COI producer directly and confirm driver/ELD before dispatch.";
    } else {
      verdictEl.classList.add("pass");
      verdictEl.textContent = "PASS: Standard Tender Approval";
      summaryEl.textContent = "Low structural fraud indicators. Proceed with standard rate confirmation and tracking rules.";
    }

    const list = document.getElementById("fraud-flags-list");
    list.textContent = "";
    const items = flags.length ? flags : ["No high-severity fraud flags triggered across 10 onboarding checks."];
    for (const msg of items) {
      const li = document.createElement("li");
      li.textContent = msg;
      list.appendChild(li);
    }
    if (announce) {
      document.getElementById("fraud-status").textContent = announce;
    }
  }

  function decodeEdi(announce) {
    const raw = (document.getElementById("edi-input").value || "").trim();
    const tbody = document.getElementById("edi-tbody");
    tbody.textContent = "";
    if (!raw) {
      document.getElementById("edi-status").textContent = "Enter an anonymized ANSI X12 payload to decode.";
      return;
    }
    const elemSep = raw.startsWith("ISA") && raw.length > 3 ? raw[3] : "*";
    const segTerm = raw.includes("~") ? "~" : "\n";
    const rawSegs = raw.split(segTerm).map((s) => s.replace(/[\r\n]+/g, "").trim()).filter(Boolean);

    let txCode = "Unknown";
    let ctrlNum = "N/A";
    let stIdx = -1;
    let seIdx = -1;
    let seReportedCount = null;

    rawSegs.forEach((seg, idx) => {
      const parts = seg.split(elemSep);
      const tag = parts[0] || "";
      if (tag === "ST") {
        stIdx = idx;
        txCode = parts[1] || "Unknown";
        ctrlNum = parts[2] || "N/A";
      }
      if (tag === "SE") {
        seIdx = idx;
        seReportedCount = parseInt(parts[1], 10);
      }

      const tr = document.createElement("tr");
      const values = [
        String(idx + 1),
        tag,
        SEG_MEANINGS[tag] || "X12 Freight Segment",
        parts.slice(1).filter(Boolean).slice(0, 6).join(" | ") || "(control)"
      ];
      for (const v of values) {
        const td = document.createElement("td");
        td.textContent = v;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });

    document.getElementById("edi-tx-type").textContent = TX_LABELS[txCode] || ("X12 " + txCode);
    document.getElementById("edi-seg-count").textContent = String(rawSegs.length);
    document.getElementById("edi-ctrl").textContent = ctrlNum;

    const envEl = document.getElementById("edi-envelope");
    if (stIdx >= 0 && seIdx > stIdx && seReportedCount !== null) {
      const actualInner = seIdx - stIdx + 1;
      if (actualInner === seReportedCount) {
        envEl.textContent = "PASS (SE count " + actualInner + " matches)";
      } else {
        envEl.textContent = "WARN (SE=" + seReportedCount + ", actual=" + actualInner + ")";
      }
    } else {
      envEl.textContent = "WARN (Missing ST/SE envelope)";
    }

    if (announce) {
      document.getElementById("edi-status").textContent = announce;
    }
  }

  document.querySelectorAll("[data-fraud-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = FRAUD_PRESETS[btn.dataset.fraudPreset];
      if (!p) return;
      document.getElementById("f-age").value = String(p.age);
      document.getElementById("f-units").value = String(p.units);
      document.getElementById("f-oos").value = String(p.oos);
      document.getElementById("f-coi").value = p.coi;
      document.getElementById("c-contact").checked = p.contact;
      document.getElementById("c-webmail").checked = p.webmail;
      document.getElementById("c-bank").checked = p.bank;
      document.getElementById("c-virtual").checked = p.virtual;
      document.getElementById("c-gps-refuse").checked = p.gps;
      document.getElementById("c-below-mkt").checked = p.below;
      document.querySelectorAll("[data-fraud-preset]").forEach((b) => b.classList.toggle("is-active", b === btn));
      scoreFraud("Loaded carrier preset: " + p.label + ".");
    });
  });

  document.getElementById("fraud-form").addEventListener("input", () => scoreFraud(""));
  document.getElementById("fraud-form").addEventListener("submit", (e) => {
    e.preventDefault();
    scoreFraud("Carrier fraud risk score updated.");
  });

  document.querySelectorAll("[data-edi-sample]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.dataset.ediSample;
      document.getElementById("edi-input").value = EDI_SAMPLES[code] || "";
      document.querySelectorAll("[data-edi-sample]").forEach((b) => b.classList.toggle("is-active", b === btn));
      decodeEdi("Loaded sample ANSI X12 EDI " + code + " transaction.");
    });
  });

  document.getElementById("edi-form").addEventListener("submit", (e) => {
    e.preventDefault();
    decodeEdi("ANSI X12 payload decoded and audited.");
  });

  document.getElementById("edi-input").value = EDI_SAMPLES["204"];
  scoreFraud("");
  decodeEdi("");
})();
