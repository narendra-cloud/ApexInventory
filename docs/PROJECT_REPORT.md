# Smart Inventory & Sales Management System with Sales Analytics and Demand Forecasting

**Academic Project Report & Viva Defense Documentation**  
**Degree:** Bachelor of Engineering (B.E.) in Artificial Intelligence & Data Science  
**Year:** 2nd Year (Semester IV)  
**Academic Year:** 2025–2026  

---

## 1. Abstract & Executive Summary

Small and medium-sized retail enterprises frequently suffer from inventory stockouts or costly overstocking due to reliance on manual record-keeping and intuitive ordering. This project presents **ApexInventory**, an integrated full-stack enterprise platform that combines:
1. **Web Development:** Modern Single-Page Application (React 19, Tailwind CSS, Vite) paired with a RESTful backend architecture (Python Flask, SQLAlchemy ORM).
2. **Database Management System (DBMS):** Relational schema in 3rd Normal Form (3NF) on MySQL 8.0 with transactional atomicity for Point of Sale (POS) checkouts and an immutable audit ledger of stock movements.
3. **Data Analytics:** Real-time financial KPI aggregation, multi-period revenue tracking (Daily, Weekly, Monthly, Yearly), product velocity analysis, and tax-compliant GST billing.
4. **Machine Learning & Time-Series Forecasting:** Supervised Ridge Regularized Regression ($L_2$ regularization) with feature engineering (lag variables, rolling moving averages, day-of-week seasonality) to forecast future sales demand and compute dynamic reorder quantities with safety stock buffers.

---

## 2. System Architecture

```text
+-------------------------------------------------------------------+
|                        PRESENTATION TIER                          |
|         React 19 SPA • Tailwind CSS • Recharts • Vite             |
|   (Dashboard • POS Terminal • Catalog • Analytics • ML Forecast)  |
+---------------------------------+---------------------------------+
                                  | RESTful JSON (HTTP/HTTPS)
                                  v
+-------------------------------------------------------------------+
|                        APPLICATION TIER                           |
|        Python 3.11 • Flask 3.0 • JWT Auth • Flask-CORS            |
|       (Auth Controller • Products • Sales Engine • Audit)         |
+---------------------------------+---------------------------------+
                                  |
         +------------------------+------------------------+
         |                                                 |
         v                                                 v
+---------------------------------+       +---------------------------------+
|        PERSISTENCE TIER         |       |         ML ENGINE TIER          |
|    MySQL 8.0 • SQLAlchemy       |       |    Pandas • NumPy • Scikit-Learn |
| (Users, Products, Sales, Audit) |       | (Time-Series Preprocessing,     |
|                                 |       |  Ridge Regression, Buffer Math) |
+---------------------------------+       +---------------------------------+
```

---

## 3. Database Schema Design (MySQL 8.0)

The relational schema implements 8 tables with foreign keys and cascading referential integrity:

### 3.1 Entity Relationship (ER) Summary
- **`users`**: System authentication credentials, salted bcrypt password hashes, and Role-Based Access Control (`admin` vs `staff`).
- **`categories`**: Product classifications with `ON DELETE RESTRICT` constraints to prevent orphan items.
- **`suppliers`**: Vendor contacts, procurement address, and active status.
- **`customers`**: Client contact numbers, addresses, and denormalized lifetime purchasing statistics.
- **`products`**: Inventory records containing SKU, cost price, selling price, current stock, reorder levels, and supplier links.
- **`sales`**: Header records for transactions with unique invoice identifiers (`INV-YYYY-XXXX`), customer links, GST breakdown, subtotal, and payment methods.
- **`sale_items`**: Line items linked to `sales.id` via `ON DELETE CASCADE`, preserving historical unit price at time of sale.
- **`stock_movements`**: Immutable double-entry audit ledger recording intake, sale deductions, and manual warehouse adjustments with timestamps and user attribution.

---

## 4. Machine Learning Formulation & Demand Forecasting

### 4.1 Problem Definition
Given historical daily sales transactions $D = \{(t_i, y_i)\}_{i=1}^N$ for a target product $k$, predict expected unit demand $\hat{y}$ over a future horizon $H \in \{7, 14, 30\}$ days and determine optimal replenishment.

### 4.2 Feature Engineering
From raw sales logs, continuous time-series aggregation fills zero-sales dates:
1. **$x_1$ (Time Step):** Ordinal sequence index capturing macro baseline growth:
   $$x_{1,t} = t, \quad t \in \{1, 2, \dots, N\}$$
2. **$x_2$ (Seasonality / Weekend Flag):** Binary indicator for peak shopping days:
   $$x_{2,t} = \begin{cases} 1 & \text{if Day of Week} \in \{\text{Saturday, Sunday}\} \\ 0 & \text{otherwise} \end{cases}$$
3. **$x_3$ (Rolling Moving Average):** 7-day rolling demand smoothing short-term fluctuations:
   $$x_{3,t} = \frac{1}{\min(t, 7)} \sum_{j=0}^{\min(t, 7)-1} y_{t-j}$$
4. **$x_4$ (Lagged Demand):** 1-day lag variable reflecting immediate momentum:
   $$x_{4,t} = y_{t-1}$$

### 4.3 Model: Ridge Regularized Regression
In retail inventory, sudden bulk sales cause Ordinary Least Squares (OLS) to overfit. Ridge introduces an $L_2$ penalty:
$$\min_{\mathbf{w}, b} \left( \sum_{t=1}^N \left( y_t - (\mathbf{w}^T \mathbf{x}_t + b) \right)^2 + \alpha \|\mathbf{w}\|_2^2 \right)$$
where $\alpha = 1.0$ controls regularization strength, preventing coefficient explosion on anomaly spikes.

### 4.4 Smart Reorder & Safety Buffer Optimization
To balance holding costs against stockout penalties:
1. **Expected Shortage:**
   $$\text{Shortage} = \max\left(0, \sum_{h=1}^H \hat{y}_{t+h} - S_{\text{current}}\right)$$
2. **Dynamic Safety Buffer:**
   $$\text{Buffer} = \max\left(5, \left\lceil 0.5 \times R_{\text{level}} \right\rceil\right)$$
3. **Recommended Reorder:**
   $$\text{Reorder Quantity} = \begin{cases} \text{Shortage} + \text{Buffer} & \text{if } \text{Shortage} > 0 \text{ or } S_{\text{current}} \le R_{\text{level}} \\ 0 & \text{otherwise} \end{cases}$$

---

## 5. Critical Transactional Workflow (Atomicity)

```text
[User clicks "Complete Sale" in POS]
                    │
                    ▼
       1. Validate Input & Non-Empty Cart
                    │
                    ▼
       2. Check Stock Availability:
          For each item: Ensure product.quantity >= requested_quantity
          (If insufficient: Abort transaction and raise exception)
                    │
                    ▼
       3. Compute Financial Totals:
          Subtotal = sum(unit_price * qty)
          Taxable = max(0, Subtotal - Discount)
          GST Tax = Taxable * 18%
          Total Amount = Taxable + GST Tax
                    │
                    ▼
       4. Generate Unique Tax Invoice (INV-2026-XXXX)
                    │
                    ▼
       5. Atomically Decrement Product Inventory
                    │
                    ▼
       6. Append Audit Movement to Stock Movements Ledger
                    │
                    ▼
       7. Update Customer Lifetime Spend & Order Count
                    │
                    ▼
       8. Check Low-Stock Thresholds & Trigger System Alerts
                    │
                    ▼
       9. Render Verified Tax Invoice & Offer Print / PDF Download
```

---

## 6. Viva Voce Examination Cheat Sheet

### Q1: Why use Ridge Regression instead of Deep Learning (LSTM/GRU)?
> **Answer:** Retail store level sales at small-to-medium scale often possess limited historical depth (e.g. 30–90 days). Deep recurrent networks such as LSTMs suffer from severe overfitting on sparse data and require high computational overhead. Ridge Regression provides regularized, interpretable predictions with $O(N)$ execution speed suitable for microsecond inference on edge/embedded environments.

### Q2: How does the system handle database concurrency and overselling?
> **Answer:** The sales engine implements strict pre-validation where stock levels are checked before line-item generation. Within the database engine, transactions are executed with row-level locks and isolation levels that rollback all ledger writes if any item's available balance is violated.

### Q3: What is the purpose of the `stock_movements` table?
> **Answer:** It serves as an immutable double-entry ledger. Products only hold the current state (`quantity`), while `stock_movements` provides complete auditability—recording every warehouse intake, POS customer deduction, and manual count adjustment with timestamps and user IDs.

### Q4: How is GST computed?
> **Answer:** Goods and Services Tax is calculated on the net taxable amount after discounts: $\text{Tax} = (\text{Subtotal} - \text{Discount}) \times 18\%$, rounded to 2 decimal places in compliance with Indian commercial standards.
