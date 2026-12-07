# Smart Inventory & Sales Management System with Sales Analytics and Demand Forecasting

> **Production-Style Full-Stack SaaS Application for Academic Project Defense & Commercial Operations**
> Designed for **2nd-Year B.E. Artificial Intelligence & Data Science**

---

## 1. Project Overview

The **Smart Inventory & Sales Management System** (ApexInventory) is a modern cloud-ready business platform designed for retail and wholesale electronics distributors. It unifies inventory control, real-time POS sales, GST taxation compliance, automated invoice generation, business performance analytics, and predictive machine learning demand forecasting with safety stock buffers.

---

## 2. Core Capabilities & Architecture

- **Inventory Management**: Real-time CRUD operations, automatic stock decrements upon sale, minimum reorder thresholds, and double-entry stock movement audit ledger.
- **Point of Sale (POS) Terminal**: 5-step sales flow with customer selection, instant barcode/SKU search, live line totals, 18% GST auto-calculation, and multiple payment methods (UPI, Card, Cash).
- **Automated Tax Invoicing**: Generates verified printable invoices (`INV-2026-XXXX`) with PDF download capabilities.
- **Executive Analytics**: Interactive sales and revenue charts (Daily, Weekly, Monthly, Yearly), category contribution donuts, top 5 ranked products, and fast vs. slow inventory velocity.
- **AI Demand Forecasting**: Ridge regularized time-series regression with 7, 14, and 30-day horizons. Automatically computes **Expected Shortage**, **Dynamic Safety Buffers**, and **Recommended Reorder Quantities**.
- **Role-Based Access Control (RBAC)**: Distinct permissions for `Admin` (full system access) and `Staff` (POS & inventory viewing only).
- **Responsive & Dark Mode**: Modern SaaS interface built with Tailwind CSS, custom dark mode, and mobile drawer.

---

## 3. Technology Stack

### Frontend
- **React.js 19** with **Vite**
- **Tailwind CSS** (clean modern SaaS design system)
- **Recharts** (SVG charts & financial time series)
- **Lucide React** (icons)
- **Canvas-Confetti** (checkout success effects)

### Backend
- **Python 3.11+** with **Flask 3.0**
- **Flask-CORS** & **Flask-JWT-Extended**
- **SQLAlchemy ORM** & **PyMySQL**
- **RESTful API** architecture

### Database
- **MySQL 8.0**
- Fully normalized relational schema with foreign key cascades and indexes

### Machine Learning & Data Science
- **Pandas** & **NumPy** (Time-series data preprocessing, missing date reindexing, lag features)
- **Scikit-Learn** (Ridge Regression with L2 regularization, evaluation metrics: MAE, RMSE, R²)

---

## 4. Repository Structure

```text
smart-inventory-system/
├── frontend / src/
│   ├── components/
│   │   ├── common/       # StatCard, Modal, ConfirmDialog, StatusBadge, Toast, VivaGuideModal
│   │   ├── layout/       # Sidebar, TopNavbar
│   │   └── sales/        # InvoiceModal
│   ├── context/          # AuthContext, ThemeContext, InventoryContext
│   ├── pages/            # Dashboard, Products, Categories, NewSale, SalesHistory,
│   │                     # Customers, Suppliers, Analytics, DemandForecasting,
│   │                     # Invoices, Users, Settings, Login
│   ├── services/         # storage.ts (Data layer, relational simulation & API client)
│   ├── types/            # TypeScript data contracts & schema interfaces
│   ├── utils/            # formatters.ts (INR currency, DD MMM YYYY dates, CSV export)
│   ├── App.tsx
│   └── main.tsx
├── backend/
│   ├── app/
│   │   ├── models/       # SQLAlchemy models (User, Product, Category, Customer, Sale, etc.)
│   │   └── __init__.py   # Flask Application Factory & JWT setup
│   ├── config.py         # Database & ML environment configurations
│   ├── run.py            # Flask entrypoint 
│   └── requirements.txt  # Python packages
├── ml/
│   ├── preprocessing.py  # Time-series aggregation & feature engineering
│   ├── train.py          # Ridge regression training & metric evaluation
│   └── predict.py        # Horizon projection & safety buffer reorder math
├── database/
│   ├── schema.sql        # MySQL 8.0 DDL tables, foreign keys & indexes
│   └── seed.sql          # Realistic Indian retail seed dataset (25+ products, 100+ sales)
├── docker-compose.yml    # Multi-container orchestration (MySQL, Flask, Vite)
├── .env.example
└── README.md
```

---

## 5. Machine Learning & Forecasting Logic

1. **Preprocessing**:
   Aggregates raw transaction lines per product into continuous daily sales volumes $y_t$. Days without sales are reindexed with 0 units.

2. **Feature Engineering**:
   - $x_1$: Time step index (linear baseline trend)
   - $x_2$: Weekend binary indicator ($I_{weekend} \in \{0, 1\}$)
   - $x_3$: 7-day rolling moving average ($\bar{y}_{7d}$)
   - $x_4$: 1-day lag volume ($y_{t-1}$)

3. **Ridge Regression**:
   Minimizes $\sum (y_t - \hat{y}_t)^2 + \alpha ||w||_2^2$ to mitigate severe overfitting during flash sales or holiday spikes.

4. **Smart Reorder Formula**:
   $$\text{Expected Shortage} = \max(0, \text{Predicted Demand} - \text{Current Stock})$$
   $$\text{Safety Buffer} = \max(5, \lceil 0.5 \times \text{Reorder Level} \rceil)$$
   $$\text{Recommended Reorder} = \text{Shortage} + \text{Safety Buffer}$$

---

## 6. Demo Accounts (For Presentation & Viva)

| Role | Email | Password | Access Rights |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@example.com` | `admin123` | Full Access: POS, Inventory, Users, Settings, Analytics, ML |
| **Staff** | `staff@example.com` | `staff123` | Operational Access: POS Sales, Inventory & Customers |

*Note: The login screen also features 1-click viva demo buttons to instantly authenticate as either role.*

---

## 7. Local Setup Instructions

### 1. Frontend
```bash
npm install
npm run dev
# Accessible at http://localhost:3000
```

### 2. MySQL Database
```bash
mysql -u root -p < database/schema.sql
mysql -u root -p < database/seed.sql
```

### 3. Python Flask Backend & ML
```bash
cd backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
python run.py
# Backend API runs at http://localhost:5000
```

### 4. Docker Compose (Alternative)
```bash
docker-compose up --build
```
