"""
=============================================================
  app.py — Flask Backend API for AQI Prediction
  Endpoints:
    GET  /               → health check
    POST /predict        → predict AQI from city name
    GET  /metrics        → model evaluation metrics
    GET  /cities         → supported city list
=============================================================
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import pickle
import os
import numpy as np

# ─────────────────────────────────────────────
# CITY POLLUTANT DATABASE
# Average pollutant readings per city (used for prediction)
# Format: city_name_lower -> [PM2.5, PM10, NO2, SO2, CO, O3]
# ─────────────────────────────────────────────
CITY_POLLUTANTS = {
    "delhi":     {"PM2.5": 198.7, "PM10": 267.4, "NO2": 79.6, "SO2": 31.2, "CO": 3.80, "O3": 22.1},
    "mumbai":    {"PM2.5": 76.8,  "PM10": 108.9, "NO2": 46.7, "SO2": 16.4, "CO": 1.90, "O3": 48.5},
    "chennai":   {"PM2.5": 52.4,  "PM10": 78.6,  "NO2": 32.4, "SO2": 12.3, "CO": 1.40, "O3": 61.2},
    "bangalore": {"PM2.5": 67.8,  "PM10": 98.4,  "NO2": 40.3, "SO2": 15.2, "CO": 1.70, "O3": 55.8},
    "bengaluru": {"PM2.5": 67.8,  "PM10": 98.4,  "NO2": 40.3, "SO2": 15.2, "CO": 1.70, "O3": 55.8},
    "kolkata":   {"PM2.5": 165.8, "PM10": 221.3, "NO2": 69.7, "SO2": 28.6, "CO": 3.30, "O3": 27.8},
    "hyderabad": {"PM2.5": 78.4,  "PM10": 112.6, "NO2": 43.7, "SO2": 16.8, "CO": 1.90, "O3": 51.3},
    "pune":      {"PM2.5": 87.4,  "PM10": 123.6, "NO2": 49.7, "SO2": 19.1, "CO": 2.10, "O3": 47.2},
    "ahmedabad": {"PM2.5": 124.3, "PM10": 171.6, "NO2": 56.4, "SO2": 23.8, "CO": 2.80, "O3": 34.7},
    "jaipur":    {"PM2.5": 142.0, "PM10": 195.0, "NO2": 63.0, "SO2": 26.0, "CO": 3.10, "O3": 28.0},
    "lucknow":   {"PM2.5": 178.0, "PM10": 240.0, "NO2": 74.0, "SO2": 30.0, "CO": 3.60, "O3": 23.0},
    "surat":     {"PM2.5": 105.0, "PM10": 148.0, "NO2": 53.0, "SO2": 21.0, "CO": 2.50, "O3": 40.0},
    "nagpur":    {"PM2.5": 95.0,  "PM10": 136.0, "NO2": 48.0, "SO2": 19.5, "CO": 2.30, "O3": 44.0},
    "patna":     {"PM2.5": 190.0, "PM10": 255.0, "NO2": 80.0, "SO2": 32.0, "CO": 3.80, "O3": 21.0},
    "bhopal":    {"PM2.5": 118.0, "PM10": 163.0, "NO2": 56.0, "SO2": 22.0, "CO": 2.70, "O3": 38.0},
    "visakhapatnam": {"PM2.5": 62.0, "PM10": 91.0, "NO2": 36.0, "SO2": 14.0, "CO": 1.60, "O3": 58.0},
    "coimbatore": {"PM2.5": 48.0, "PM10": 72.0, "NO2": 28.0, "SO2": 11.0, "CO": 1.30, "O3": 66.0},
    "kochi":     {"PM2.5": 44.0,  "PM10": 66.0,  "NO2": 26.0, "SO2": 10.5, "CO": 1.20, "O3": 68.0},
    "indore":    {"PM2.5": 112.0, "PM10": 156.0, "NO2": 54.0, "SO2": 21.5, "CO": 2.60, "O3": 40.0},
    "kanpur":    {"PM2.5": 195.0, "PM10": 260.0, "NO2": 82.0, "SO2": 33.0, "CO": 3.90, "O3": 21.5},
    "agra":      {"PM2.5": 172.0, "PM10": 232.0, "NO2": 72.0, "SO2": 29.5, "CO": 3.50, "O3": 24.0},
    "varanasi":  {"PM2.5": 182.0, "PM10": 245.0, "NO2": 76.0, "SO2": 31.0, "CO": 3.70, "O3": 22.5},
    "guwahati":  {"PM2.5": 88.0,  "PM10": 125.0, "NO2": 47.0, "SO2": 18.5, "CO": 2.10, "O3": 47.0},
    "chandigarh":{"PM2.5": 102.0, "PM10": 144.0, "NO2": 51.0, "SO2": 20.5, "CO": 2.40, "O3": 43.0},
    "amritsar":  {"PM2.5": 138.0, "PM10": 190.0, "NO2": 61.0, "SO2": 25.0, "CO": 3.00, "O3": 30.0},
    "new delhi": {"PM2.5": 215.0, "PM10": 285.0, "NO2": 85.0, "SO2": 34.0, "CO": 4.10, "O3": 19.5},
}

# ─────────────────────────────────────────────
# AQI SCALE DEFINITIONS
# ─────────────────────────────────────────────
AQI_SCALE = [
    {"min": 0,   "max": 50,  "category": "Good",         "color": "#00e676",
     "health": "Air quality is satisfactory. No health risk. Enjoy outdoor activities!",
     "icon": "😊"},
    {"min": 51,  "max": 100, "category": "Satisfactory", "color": "#c6ff00",
     "health": "Air quality is acceptable. Unusually sensitive people should consider limiting prolonged outdoor exertion.",
     "icon": "🙂"},
    {"min": 101, "max": 200, "category": "Moderate",     "color": "#ffab00",
     "health": "People with respiratory or heart diseases, the elderly and children should limit prolonged outdoor exertion.",
     "icon": "😐"},
    {"min": 201, "max": 300, "category": "Poor",         "color": "#ff6d00",
     "health": "Everyone may begin to experience health effects. Sensitive groups should avoid outdoor activity. Wear a mask.",
     "icon": "😷"},
    {"min": 301, "max": 400, "category": "Very Poor",    "color": "#f44336",
     "health": "Health alert! Everyone may experience serious health effects. Avoid outdoor activity. Keep windows closed.",
     "icon": "🚨"},
    {"min": 401, "max": 999, "category": "Severe",       "color": "#9c27b0",
     "health": "Health emergency! Everyone is likely to be affected seriously. Stay indoors with air purifiers. Seek medical help if needed.",
     "icon": "☠️"},
]

def get_aqi_info(aqi: int) -> dict:
    """Return category, color, health advice for a given AQI value."""
    for band in AQI_SCALE:
        if band["min"] <= aqi <= band["max"]:
            return band
    return AQI_SCALE[-1]

def get_main_pollutants(pollutants: dict) -> list:
    """Identify the main contributing pollutants based on threshold levels."""
    thresholds = {
        "PM2.5": 60,   # µg/m³
        "PM10":  100,  # µg/m³
        "NO2":   80,   # µg/m³
        "SO2":   80,   # µg/m³
        "CO":    2.0,  # mg/m³
        "O3":    100,  # µg/m³ (elevated O3 means LOW is safer)
    }
    main = []
    for p, threshold in thresholds.items():
        if p == "O3":
            if pollutants.get(p, 100) < 30:   # Very low O3 can be bad
                main.append(p)
        else:
            if pollutants.get(p, 0) > threshold:
                main.append(p)
    return main if main else ["PM2.5"]  # Default

# ─────────────────────────────────────────────
# LOAD TRAINED MODEL
# ─────────────────────────────────────────────
BASE_DIR   = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "model.pkl")

bundle = None
if os.path.exists(MODEL_PATH):
    with open(MODEL_PATH, "rb") as f:
        bundle = pickle.load(f)
    print(f"✅ Model loaded: {bundle['best_model_name']}")
else:
    print("⚠️  model.pkl not found — run train_model.py first!")

# ─────────────────────────────────────────────
# FLASK APP
# ─────────────────────────────────────────────
app = Flask(__name__)
CORS(app)   # Allow cross-origin requests from frontend

# ── Health Check ──────────────────────────────
@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "status": "running",
        "message": "AQI Prediction API is live!",
        "model_loaded": bundle is not None,
        "model_name": bundle["best_model_name"] if bundle else None
    })

# ── Predict AQI ───────────────────────────────
@app.route("/predict", methods=["POST"])
def predict():
    """
    POST /predict
    Body: { "city": "Delhi" }
    Returns AQI prediction with full details.
    """
    try:
        data = request.get_json()
        city_raw = data.get("city", "").strip()

        if not city_raw:
            return jsonify({"error": "City name is required"}), 400

        city_key = city_raw.lower()

        # Look up city pollutants
        if city_key not in CITY_POLLUTANTS:
            return jsonify({
                "error": f"City '{city_raw}' not found in database. Try: Delhi, Mumbai, Chennai, Bangalore, Kolkata, Hyderabad, Pune, Ahmedabad, Jaipur, Lucknow, etc."
            }), 404

        pollutants = CITY_POLLUTANTS[city_key]

        # Determine city_encoded
        # Use nearest match from label encoder or default to 0
        city_encoded = 0
        if bundle:
            le = bundle["label_encoder"]
            # Find closest match among known cities
            known = [c.lower() for c in le.classes_]
            for i, kc in enumerate(known):
                if kc in city_key or city_key in kc:
                    city_encoded = i
                    break

        # Build feature vector: [PM2.5, PM10, NO2, SO2, CO, O3, City_Encoded]
        features = np.array([[
            pollutants["PM2.5"],
            pollutants["PM10"],
            pollutants["NO2"],
            pollutants["SO2"],
            pollutants["CO"],
            pollutants["O3"],
            city_encoded
        ]])

        # Predict
        if bundle:
            model  = bundle["model"]
            scaler = bundle["scaler"]
            if bundle["use_scaled"]:
                features = scaler.transform(features)
            aqi_raw = model.predict(features)[0]
            aqi     = max(0, min(500, int(round(aqi_raw))))
            model_name = bundle["best_model_name"]
            metrics    = bundle["best_metrics"]
        else:
            # Fallback formula if no model loaded
            p = pollutants
            aqi = int(0.82*p["PM2.5"] + 0.25*p["PM10"] + 0.45*p["NO2"] +
                      0.60*p["SO2"]  + 8.5*p["CO"]    - 0.15*p["O3"] + 12)
            aqi = max(0, min(500, aqi))
            model_name = "Formula Fallback"
            metrics    = {"mae": None, "rmse": None, "r2": None, "accuracy": None}

        # Get AQI info
        aqi_info      = get_aqi_info(aqi)
        main_polluts  = get_main_pollutants(pollutants)
        feat_imp      = bundle["feature_importance"] if bundle else {}
        all_metrics   = bundle["all_metrics"]        if bundle else {}

        return jsonify({
            "city":           city_raw.title(),
            "aqi":            aqi,
            "category":       aqi_info["category"],
            "color":          aqi_info["color"],
            "health_advice":  aqi_info["health"],
            "icon":           aqi_info["icon"],
            "main_pollutants": main_polluts,
            "pollutant_values": pollutants,
            "model_used":     model_name,
            "confidence":     round(metrics.get("r2", 0) * 100, 2) if metrics.get("r2") else None,
            "metrics": {
                "mae":      metrics.get("mae"),
                "rmse":     metrics.get("rmse"),
                "r2":       metrics.get("r2"),
                "accuracy": metrics.get("accuracy"),
            },
            "feature_importance": feat_imp,
            "all_models":     all_metrics,
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500

# ── Model Metrics ─────────────────────────────
@app.route("/metrics", methods=["GET"])
def metrics():
    """GET /metrics — returns all model comparison metrics."""
    if not bundle:
        return jsonify({"error": "Model not loaded"}), 500
    return jsonify({
        "best_model":  bundle["best_model_name"],
        "best_metrics": bundle["best_metrics"],
        "all_models":  bundle["all_metrics"],
        "feature_importance": bundle["feature_importance"],
    })

# ── Cities List ───────────────────────────────
@app.route("/cities", methods=["GET"])
def cities():
    """GET /cities — returns list of supported cities."""
    return jsonify({
        "cities": sorted([c.title() for c in CITY_POLLUTANTS.keys()])
    })

# ─────────────────────────────────────────────
# RUN
# ─────────────────────────────────────────────
if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)
