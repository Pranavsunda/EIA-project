"""
=============================================================
  train_model.py — AQI Prediction ML Pipeline
  Trains multiple models, picks the best, saves it as model.pkl
=============================================================
"""

import pandas as pd
import numpy as np
import pickle
import os
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.tree import DecisionTreeRegressor
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from sklearn.neighbors import KNeighborsRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
import warnings
warnings.filterwarnings("ignore")

# ─────────────────────────────────────────────
# STEP 1: LOAD DATA
# ─────────────────────────────────────────────
print("=" * 60)
print("  AQI PREDICTION — ML TRAINING PIPELINE")
print("=" * 60)

# Build path relative to this script's location
BASE_DIR    = os.path.dirname(os.path.abspath(__file__))
DATASET_PATH = os.path.join(BASE_DIR, '..', 'dataset', 'air_quality_data.csv')
MODEL_PATH   = os.path.join(BASE_DIR, 'model.pkl')

df = pd.read_csv(DATASET_PATH)
print(f"\n✅ Dataset loaded: {df.shape[0]} rows × {df.shape[1]} columns")
print(df.head(3).to_string(index=False))

# ─────────────────────────────────────────────
# STEP 2: PREPROCESSING
# ─────────────────────────────────────────────
print("\n[STEP 2] Preprocessing...")

# Encode city as numeric feature
le = LabelEncoder()
df['City_Encoded'] = le.fit_transform(df['City'])

# Feature columns and target
FEATURES = ['PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3', 'City_Encoded']
TARGET   = 'AQI'

X = df[FEATURES]
y = df[TARGET]

# Train-test split (80/20)
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42
)

# Feature scaling (used for Linear Regression and KNN)
scaler = StandardScaler()
X_train_sc = scaler.fit_transform(X_train)
X_test_sc  = scaler.transform(X_test)

print(f"   Train size: {X_train.shape[0]}  |  Test size: {X_test.shape[0]}")

# ─────────────────────────────────────────────
# STEP 3: DEFINE & TRAIN ALL MODELS
# ─────────────────────────────────────────────
print("\n[STEP 3] Training models...")

models = {
    "Linear Regression":   (LinearRegression(),                              True),
    "Ridge Regression":    (Ridge(alpha=1.0),                                True),
    "Decision Tree":       (DecisionTreeRegressor(max_depth=8, random_state=42), False),
    "Random Forest":       (RandomForestRegressor(n_estimators=200, max_depth=10, random_state=42), False),
    "Gradient Boosting":   (GradientBoostingRegressor(n_estimators=200, learning_rate=0.05, max_depth=5, random_state=42), False),
    "KNN":                 (KNeighborsRegressor(n_neighbors=5),              True),
}

results = {}

for name, (model, use_scaled) in models.items():
    Xtr = X_train_sc if use_scaled else X_train
    Xte = X_test_sc  if use_scaled else X_test

    model.fit(Xtr, y_train)
    preds = model.predict(Xte)

    mae  = mean_absolute_error(y_test, preds)
    rmse = np.sqrt(mean_squared_error(y_test, preds))
    r2   = r2_score(y_test, preds)

    results[name] = {
        "model":      model,
        "use_scaled": use_scaled,
        "mae":        round(mae, 3),
        "rmse":       round(rmse, 3),
        "r2":         round(r2, 4),
        "accuracy":   round(r2 * 100, 2),
    }
    print(f"   {name:<25} MAE={mae:.2f}  RMSE={rmse:.2f}  R²={r2:.4f}")

# ─────────────────────────────────────────────
# STEP 4: SELECT BEST MODEL (highest R²)
# ─────────────────────────────────────────────
best_name = max(results, key=lambda k: results[k]["r2"])
best      = results[best_name]
print(f"\n🏆 Best Model: {best_name}  (R²={best['r2']}, Accuracy={best['accuracy']}%)")

# ─────────────────────────────────────────────
# STEP 5: FEATURE IMPORTANCE
# ─────────────────────────────────────────────
feat_importance = {}
try:
    # Works for Random Forest / Gradient Boosting
    fi = best["model"].feature_importances_
    feat_importance = dict(zip(FEATURES, [round(float(v), 4) for v in fi]))
    print("\n📊 Feature Importances:")
    for f, v in sorted(feat_importance.items(), key=lambda x: -x[1]):
        print(f"   {f:<20} {v:.4f}")
except AttributeError:
    # Linear models use coefficients
    try:
        coefs = best["model"].coef_
        feat_importance = dict(zip(FEATURES, [round(abs(float(v)), 4) for v in coefs]))
    except Exception:
        feat_importance = {f: round(1/len(FEATURES), 4) for f in FEATURES}

# ─────────────────────────────────────────────
# STEP 6: SAVE MODEL BUNDLE AS PICKLE
# ─────────────────────────────────────────────
all_metrics = {
    name: {k: v for k, v in res.items() if k != "model"}
    for name, res in results.items()
}

bundle = {
    "model":            best["model"],
    "scaler":           scaler,
    "label_encoder":    le,
    "features":         FEATURES,
    "use_scaled":       best["use_scaled"],
    "best_model_name":  best_name,
    "best_metrics":     {
        "mae":      best["mae"],
        "rmse":     best["rmse"],
        "r2":       best["r2"],
        "accuracy": best["accuracy"],
    },
    "all_metrics":       all_metrics,
    "feature_importance": feat_importance,
    "city_list":         list(le.classes_),
}

with open(MODEL_PATH, "wb") as f:
    pickle.dump(bundle, f)

print(f"\n✅ Model saved to: {MODEL_PATH}")
print("=" * 60)
print("  TRAINING COMPLETE!")
print("=" * 60)
