"""
Machine Learning Preprocessing Pipeline for Sales Demand Forecasting
2nd-Year BE AI & Data Science Curriculum Standards
"""

import pandas as pd
import numpy as np
from datetime import datetime, timedelta

def preprocess_sales_series(sales_df, product_id, lookback_days=30):
    """
    Cleans raw transaction rows into an aggregated daily time-series.
    Handles missing dates with zero-sales imputation.
    Generates time lag features and rolling averages.
    """
    if sales_df.empty:
        return pd.DataFrame()
    
    # Filter for selected product
    df = sales_df[sales_df['product_id'] == product_id].copy()
    if df.empty:
        return pd.DataFrame()
    
    df['sale_date'] = pd.to_datetime(df['sale_date']).dt.date
    daily_sales = df.groupby('sale_date')['quantity'].sum().reset_index()
    daily_sales.columns = ['date', 'quantity']
    
    # Fill gaps across date range to preserve true zero-demand days
    daily_sales['date'] = pd.to_datetime(daily_sales['date'])
    daily_sales = daily_sales.set_index('date')
    
    idx = pd.date_range(daily_sales.index.min(), daily_sales.index.max())
    daily_sales = daily_sales.reindex(idx, fill_value=0).reset_index()
    daily_sales.rename(columns={'index': 'date'}, inplace=True)
    
    # Feature Engineering
    daily_sales['day_of_week'] = daily_sales['date'].dt.dayofweek
    daily_sales['is_weekend'] = daily_sales['day_of_week'].isin([5, 6]).astype(int)
    daily_sales['rolling_7d_avg'] = daily_sales['quantity'].rolling(window=7, min_periods=1).mean()
    daily_sales['lag_1d'] = daily_sales['quantity'].shift(1).fillna(0)
    daily_sales['lag_7d'] = daily_sales['quantity'].shift(7).fillna(0)
    
    # Ordinal day index for trend regression
    daily_sales['time_step'] = np.arange(len(daily_sales))
    
    return daily_sales
