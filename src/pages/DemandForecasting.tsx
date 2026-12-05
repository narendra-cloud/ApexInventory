import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  TrendingUp,
  AlertTriangle,
  Package,
  Layers,
  CheckCircle,
  ArrowRight,
  BrainCircuit,
  RotateCw,
  Sliders,
  ShieldAlert,
  ShoppingCart,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  ReferenceLine,
} from 'recharts';
import { useInventory } from '../context/InventoryContext';
import { storageService } from '../services/storage';
import { ForecastResult, Product } from '../types';
import { StatusBadge } from '../components/common/StatusBadge';
import { formatCurrency } from '../utils/formatters';
import { showToast } from '../components/common/Toast';

interface DemandForecastingProps {
  initialProductId?: number;
}

export const DemandForecasting: React.FC<DemandForecastingProps> = ({
  initialProductId,
}) => {
  const { products, adjustStock } = useInventory();

  const [selectedProductId, setSelectedProductId] = useState<number>(() => {
    if (initialProductId && products.some(p => p.id === initialProductId)) {
      return initialProductId;
    }
    return products[0]?.id ?? 0;
  });

  const [horizonDays, setHorizonDays] = useState<7 | 14 | 30>(7);
  const [isLoading, setIsLoading] = useState(false);
  const [forecastResult, setForecastResult] = useState<ForecastResult | null>(null);
  const lastInitialProductIdRef = React.useRef<number | undefined>(initialProductId);

  // Sync when navigating here with a new initialProductId
  useEffect(() => {
    if (
      initialProductId &&
      initialProductId !== lastInitialProductIdRef.current &&
      products.some(p => p.id === initialProductId)
    ) {
      lastInitialProductIdRef.current = initialProductId;
      setSelectedProductId(initialProductId);
    }
  }, [initialProductId, products]);

  // Keep selectedProductId valid if products list changes (e.g. empty, added, deleted)
  useEffect(() => {
    if (products.length === 0) {
      setSelectedProductId(0);
      setForecastResult(null);
      return;
    }

    setSelectedProductId(prev => {
      if (products.some(p => p.id === prev)) return prev;
      if (initialProductId && products.some(p => p.id === initialProductId)) {
        return initialProductId;
      }
      return products[0].id;
    });
  }, [products, initialProductId]);

  // Compute forecast
  const runPrediction = (prodId: number, days: number) => {
    if (!prodId || !products.some(p => p.id === prodId)) {
      setForecastResult(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setTimeout(() => {
      try {
        const res = storageService.runForecast(prodId, days);
        setForecastResult(res);
      } catch (err: any) {
        setForecastResult(null);
        showToast('Forecast Error', 'error', err.message || 'Failed to predict demand.');
      } finally {
        setIsLoading(false);
      }
    }, 300);
  };

  useEffect(() => {
    if (selectedProductId && products.some(p => p.id === selectedProductId)) {
      runPrediction(selectedProductId, horizonDays);
    } else {
      setForecastResult(null);
    }
  }, [selectedProductId, horizonDays, products.length]);

  const selectedProduct = useMemo(() => {
    return products.find(p => p.id === selectedProductId);
  }, [products, selectedProductId]);

  // Combined chart data: historical points + predicted points
  const combinedChartData = useMemo(() => {
    if (!forecastResult) return [];

    const historyMapped = forecastResult.historical_points.map(pt => ({
      date: pt.displayDate,
      actualSales: pt.quantity,
      forecastedSales: null,
      type: 'Historical',
    }));

    // Bridge point to connect the lines
    const lastHist = historyMapped[historyMapped.length - 1];
    const bridgePoint = lastHist
      ? [{ date: lastHist.date, actualSales: lastHist.actualSales, forecastedSales: lastHist.actualSales }]
      : [];

    const futureMapped = forecastResult.forecast_points.map(pt => ({
      date: pt.displayDate,
      actualSales: null,
      forecastedSales: pt.predicted_quantity,
      type: 'Forecast',
    }));

    return [...historyMapped.slice(0, -1), ...bridgePoint, ...futureMapped];
  }, [forecastResult]);

  // Quick Restock from Recommendation
  const handleQuickReorder = async () => {
    if (!forecastResult || !selectedProduct) return;
    const reorderQty = forecastResult.recommended_reorder;
    if (reorderQty <= 0) {
      showToast('No Reorder Needed', 'info', 'Current stock is already sufficient for forecasted demand.');
      return;
    }

    try {
      const res = await adjustStock(selectedProduct.id, selectedProduct.quantity + reorderQty);
      if (res.synced) {
        showToast(
          'Reorder Processed',
          'success',
          `Restocked +${reorderQty} units in Supabase. New stock is ${selectedProduct.quantity + reorderQty} units.`
        );
      } else {
        showToast(
          'Restocked Locally — Sync Pending',
          'warning',
          res.syncError || 'Cloud sync failed; restock queued for retry.'
        );
      }
      runPrediction(selectedProduct.id, horizonDays);
    } catch (err: unknown) {
      showToast('Action Denied', 'error', err instanceof Error ? err.message : 'Could not adjust stock.');
    }
  };

  // List of all products with forecast shortage or low stock (Section 27: Low Stock & Forecast Risk Hub)
  const riskList = useMemo(() => {
    return products
      .map(p => {
        const fc = storageService.runForecast(p.id, 7);
        return {
          product: p,
          forecast: fc,
        };
      })
      .filter(item => item.forecast.expected_shortage > 0 || item.product.quantity <= item.product.reorder_level)
      .sort((a, b) => b.forecast.expected_shortage - a.forecast.expected_shortage);
  }, [products]);

  if (products.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
            Demand Forecasting
          </h1>
          <span className="flex items-center gap-1 rounded-full bg-[#8B94C8]/15 px-2.5 py-0.5 text-xs font-bold text-[#464F82]">
            <Sparkles className="h-3 w-3" /> 15-Day Moving Average
          </span>
        </div>

        <div className="rounded-2xl border border-dashed border-[#E5E9DF] bg-white p-16 text-center shadow-sm">
          <BrainCircuit className="mx-auto h-12 w-12 text-[#596054] mb-3" />
          <h3 className="text-base font-bold text-[#242820]">
            No Products in Inventory
          </h3>
          <p className="mt-1 text-xs text-[#596054] max-w-sm mx-auto">
            The database currently has no products to forecast. Add products to inventory to view historical demand averages and reorder projections.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 23. Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[#242820]">
              Demand Forecasting
            </h1>
            <span className="flex items-center gap-1 rounded-full bg-[#8B94C8]/15 px-2.5 py-0.5 text-xs font-bold text-[#464F82]">
              <Sparkles className="h-3 w-3" /> 15-Day Moving Average
            </span>
          </div>
          <p className="mt-1 text-xs text-[#596054]">
            Project short-term demand from trailing 15-day unit sales velocity and compute safety reorder buffers.
          </p>
        </div>
      </div>

      {/* Control Bar: Product Selector & Horizon */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl bg-white p-5 shadow-sm border border-[#E5E9DF]">
        {/* Product selector */}
        <div className="flex-1 max-w-lg">
          <label htmlFor="forecast-product-select" className="text-xs font-semibold text-[#242820] block mb-1.5">
            Select Product to Forecast
          </label>
          <select
            id="forecast-product-select"
            value={selectedProductId}
            onChange={e => setSelectedProductId(Number(e.target.value))}
            className="w-full rounded-xl border border-[#E5E9DF] bg-white p-2.5 text-xs font-semibold text-[#242820] focus:border-[#A3CC68] focus:outline-none"
          >
            {products.map(p => (
              <option key={p.id} value={p.id}>
                {p.name} (SKU: {p.sku}) &bull; Stock: {p.quantity} units
              </option>
            ))}
          </select>
        </div>

        {/* Forecast Horizon Selector & Action */}
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className="text-xs font-semibold text-[#242820] block mb-1.5">
              Forecast Horizon
            </span>
            <div className="flex rounded-xl bg-[#F1F3EB] border border-[#E5E9DF] p-1 text-xs font-semibold">
              {([7, 14, 30] as const).map(d => (
                <button
                  type="button"
                  key={d}
                  onClick={() => setHorizonDays(d)}
                  className={`rounded-lg px-3 py-1.5 transition-all cursor-pointer ${
                    horizonDays === d
                      ? 'bg-[#A3CC68] text-[#242820] font-bold shadow-xs'
                      : 'text-[#596054] hover:text-[#242820]'
                  }`}
                >
                  {d} Days
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => runPrediction(selectedProductId, horizonDays)}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-xl bg-[#A3CC68] px-4 py-2 text-xs font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RotateCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Calculating...' : 'Recalculate Forecast'}</span>
          </button>
        </div>
      </div>

      {/* 23. Prediction Summary Cards Grid */}
      {forecastResult && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#E5E9DF] bg-white p-5 shadow-sm">
            <span className="text-xs font-medium text-[#596054]">Projected Demand</span>
            <h3 className="mt-2 text-3xl font-bold font-mono tabular-nums text-[#464F82]">
              {forecastResult.predicted_demand} units
            </h3>
            <p className="mt-1 text-[11px] text-[#596054]">
              Over the next {forecastResult.horizon_days} days
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E9DF] bg-white p-5 shadow-sm">
            <span className="text-xs font-medium text-[#596054]">Current Warehouse Stock</span>
            <h3 className="mt-2 text-3xl font-bold font-mono tabular-nums text-[#242820]">
              {forecastResult.current_stock} units
            </h3>
            <p className="mt-1 text-[11px] text-[#596054]">
              Safety threshold: {selectedProduct?.reorder_level} units
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E9DF] bg-white p-5 shadow-sm">
            <span className="text-xs font-medium text-[#596054]">Expected Shortage</span>
            <h3
              className={`mt-2 text-3xl font-bold font-mono tabular-nums ${
                forecastResult.expected_shortage > 0
                  ? 'text-[#9E3535]'
                  : 'text-[#2E5918]'
              }`}
            >
              {forecastResult.expected_shortage} units
            </h3>
            <p className="mt-1 text-[11px] text-[#596054]">
              {forecastResult.expected_shortage > 0
                ? 'Stock-out likely without reorder'
                : 'Sufficient supply available'}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E9DF] bg-[#E8F0DE] p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#242820]">
                Recommended Reorder
              </span>
              <StatusBadge status={forecastResult.inventory_status} size="sm" />
            </div>
            <h3 className="mt-2 text-3xl font-bold font-mono tabular-nums text-[#2E5918]">
              {forecastResult.recommended_reorder} units
            </h3>
            <p className="mt-1 text-[11px] text-[#596054]">
              Includes +{forecastResult.safety_buffer} safety buffer units
            </p>
          </div>
        </div>
      )}

      {/* Main Dual-Line Time Series Chart: Historical Demand vs Predicted Demand */}
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-[#E5E9DF]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h2 className="text-base font-bold text-[#242820]">
              Trailing 15-Day Sales vs. Forecast Projection
            </h2>
            <p className="text-xs text-[#596054]">
              Historical daily unit sales (solid green line) and moving-average daily projection (dashed purple line)
            </p>
          </div>

          {forecastResult && forecastResult.recommended_reorder > 0 && (
            <button
              type="button"
              onClick={() => void handleQuickReorder()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#A3CC68] px-3.5 py-2 text-xs font-semibold text-[#242820] shadow-sm hover:bg-[#93BE58] transition-colors cursor-pointer"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              <span>Restock Recommended ({forecastResult.recommended_reorder} Units)</span>
            </button>
          )}
        </div>

        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={combinedChartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E9DF" />
              <XAxis dataKey="date" stroke="#596054" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis
                stroke="#596054"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={val => `${val} u`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E5E9DF',
                  borderRadius: '12px',
                  color: '#242820',
                  fontSize: '12px',
                  boxShadow: '0 4px 12px rgba(36, 40, 32, 0.08)',
                }}
                formatter={(value: any, name: any) => [
                  `${value} units`,
                  name === 'actualSales' ? 'Actual Sales' : 'Projected Demand',
                ]}
              />
              <Legend
                verticalAlign="top"
                align="right"
                wrapperStyle={{ paddingBottom: '16px', fontSize: '12px' }}
              />
              <Line
                type="monotone"
                dataKey="actualSales"
                name="Actual Sales (Past)"
                stroke="#80BD55"
                strokeWidth={2.5}
                dot={{ r: 3, fill: '#80BD55' }}
                activeDot={{ r: 5 }}
              />
              <Line
                type="monotone"
                dataKey="forecastedSales"
                name="Projected Demand (Forecast)"
                stroke="#8B94C8"
                strokeWidth={2.5}
                strokeDasharray="5 5"
                dot={{ r: 3, fill: '#8B94C8' }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Forecast Method & Reorder Buffer */}
      {forecastResult && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-[#E5E9DF] bg-white p-5 shadow-sm md:col-span-2">
            <div className="flex items-center gap-2 mb-3">
              <BrainCircuit className="h-4 w-4 text-[#464F82]" />
              <h3 className="text-sm font-bold text-[#242820]">
                Forecast Method &amp; Historical Window
              </h3>
            </div>

            <div className="grid grid-cols-3 gap-4 text-center py-2 bg-[#F1F3EB] rounded-xl mb-4 border border-[#E5E9DF]">
              <div>
                <span className="text-[11px] text-[#596054] block">Trailing Window</span>
                <span className="text-lg font-bold font-mono tabular-nums text-[#464F82]">
                  {forecastResult.evaluation_metrics.sample_points} days
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[#596054] block">Horizon</span>
                <span className="text-lg font-bold font-mono tabular-nums text-[#242820]">
                  {forecastResult.horizon_days} days
                </span>
              </div>
              <div>
                <span className="text-[11px] text-[#596054] block">Projected Total</span>
                <span className="text-lg font-bold font-mono tabular-nums text-[#242820]">
                  {forecastResult.predicted_demand} units
                </span>
              </div>
            </div>

            <p className="text-xs text-[#596054] leading-relaxed">
              <strong className="text-[#242820]">Calculation Method:</strong> Computes the trailing 15-day daily sales moving average from completed (non-cancelled) orders in the business timezone and projects that average daily rate across the selected forecast horizon.
            </p>
          </div>

          {/* Smart Reorder Math Box */}
          <div className="rounded-2xl border border-[#E5E9DF] bg-white p-5 shadow-sm space-y-2 text-xs">
            <h3 className="font-bold text-[#242820] flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-[#F2B85B]" />
              Buffer Stock Formula
            </h3>
            <p className="text-[#596054] text-[11px]">
              Safety buffer derived from product reorder threshold:
            </p>
            <div className="rounded-lg bg-[#F1F3EB] border border-[#E5E9DF] p-2.5 font-mono text-[11px] text-[#242820] space-y-1 tabular-nums">
              <p>Shortage = max(0, {forecastResult.predicted_demand} - {forecastResult.current_stock}) = {forecastResult.expected_shortage}</p>
              <p>Buffer = max(5, ceil(0.5 &times; {selectedProduct?.reorder_level ?? 0})) = {forecastResult.safety_buffer}</p>
              <p className="font-bold text-[#464F82]">
                Reorder = {forecastResult.expected_shortage} + {forecastResult.safety_buffer} = {forecastResult.recommended_reorder}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 27. Low Stock & Forecast Risk Hub Table */}
      <div className="rounded-2xl bg-white p-6 shadow-sm border border-[#E5E9DF]">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-[#242820]">
              Inventory Shortage & Forecast Risk Hub ({riskList.length} items flagged)
            </h3>
            <p className="text-xs text-[#596054]">
              Aggregated across all catalog items to detect stockouts before they happen
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E9DF] bg-[#E8F0DE] text-[#242820]">
                <th className="py-3 pl-4 font-semibold">Product</th>
                <th className="py-3 font-semibold">SKU</th>
                <th className="py-3 text-center font-semibold">Stock Available</th>
                <th className="py-3 text-center font-semibold">7-Day Projected Demand</th>
                <th className="py-3 text-center font-semibold">Expected Shortage</th>
                <th className="py-3 text-center font-semibold">Recommended Reorder</th>
                <th className="py-3 pr-4 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9DF]">
              {riskList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#596054]">
                    No products are currently flagged for forecast shortages or low stock.
                  </td>
                </tr>
              ) : (
                riskList.map(({ product, forecast }) => (
                  <tr key={product.id} className="hover:bg-[#F1F3EB]/60">
                    <td className="py-3 pl-4 font-semibold text-[#242820]">
                      {product.name}
                    </td>
                    <td className="py-3 font-mono text-[#596054]">{product.sku}</td>
                    <td className="py-3 text-center font-mono tabular-nums font-bold text-[#242820]">
                      {product.quantity}
                    </td>
                    <td className="py-3 text-center font-mono tabular-nums font-semibold text-[#464F82]">
                      {forecast.predicted_demand}
                    </td>
                    <td className="py-3 text-center">
                      <span
                        className={`font-mono tabular-nums font-bold ${
                          forecast.expected_shortage > 0 ? 'text-[#9E3535]' : 'text-[#596054]'
                        }`}
                      >
                        {forecast.expected_shortage}
                      </span>
                    </td>
                    <td className="py-3 text-center">
                      <span className="rounded bg-[#E8F0DE] px-2 py-0.5 font-mono tabular-nums font-bold text-[#2E5918]">
                        +{forecast.recommended_reorder}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProductId(product.id);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#464F82] hover:text-[#242820] hover:underline cursor-pointer"
                      >
                        Analyze <ArrowRight className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
