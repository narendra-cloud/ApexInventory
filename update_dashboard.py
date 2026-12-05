with open('src/pages/Dashboard.tsx', 'r') as f:
    content = f.read()

target = '''          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center mb-6">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Sales Overview</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Gross revenue trends across selected timeframes</p>
            </div>

            {/* Period Switcher */}
            <div className="flex rounded-xl bg-slate-100 dark:bg-[#252630] p-1 text-xs font-semibold border border-transparent dark:border-[#323440]">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map(p => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`rounded-lg px-3 py-1.5 capitalize transition-all cursor-pointer ${
                    period === p
                      ? 'bg-white dark:bg-blue-600 text-blue-600 dark:text-white font-bold shadow-xs'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesTrendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" className="dark:stroke-slate-800" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={val => `₹${val > 1000 ? `${Math.round(val / 1000)}k` : val}`}
                />
                <Tooltip
                  formatter={(val: any) => [formatCurrency(Number(val)), 'Revenue']}
                  contentStyle={{
                    backgroundColor: '#1e293b',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#salesGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>'''

replacement = '''          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center mb-6">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Sales Overview</h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/10 px-2.5 py-0.5 text-xs font-bold text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
                  <span>{formatCurrency(periodStats.totalRev)}</span>
                  <span className="text-slate-400 dark:text-slate-500">&bull;</span>
                  <span>{periodStats.totalOrders} {periodStats.totalOrders === 1 ? 'sale' : 'sales'}</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Gross revenue trends across selected timeframes</p>
            </div>

            {/* Period Switcher */}
            <div className="flex rounded-xl bg-slate-100 dark:bg-[#252630] p-1 text-xs font-semibold border border-transparent dark:border-[#323440]">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map(p => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`rounded-lg px-3 py-1.5 capitalize transition-all cursor-pointer ${
                    period === p
                      ? 'bg-white dark:bg-blue-600 text-blue-600 dark:text-white font-bold shadow-xs'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="relative h-72 w-full">
            {periodStats.totalRev === 0 && periodStats.totalOrders === 0 && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-50/60 dark:bg-[#1c1d22]/80 backdrop-blur-[1px] rounded-xl text-center p-4">
                <ShoppingCart className="h-8 w-8 text-slate-400 dark:text-slate-500 mb-2 stroke-[1.5]" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">No sales recorded in this timeframe</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs mt-0.5">
                  Transactions recorded via the POS counter will immediately display here.
                </p>
              </div>
            )}
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesTrendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" className="dark:stroke-[#262833]" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                  domain={[0, 'auto']}
                  tickFormatter={val => `₹${val >= 1000 ? `${Math.round(val / 1000)}k` : val}`}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="rounded-xl bg-[#1c1d22] border border-[#2f313c] p-3 shadow-2xl text-xs text-white min-w-[150px]">
                          <p className="font-bold text-slate-200 mb-2 pb-1 border-b border-[#2f313c] flex items-center justify-between">
                            <span>{label}</span>
                            <span className="text-[10px] text-blue-400 font-semibold uppercase tracking-wider">{period}</span>
                          </p>
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-slate-400 text-[11px]">Revenue:</span>
                              <span className="font-mono font-bold text-blue-400 text-[12px]">{formatCurrency(data.revenue)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-slate-400 text-[11px]">Orders:</span>
                              <span className="font-mono font-bold text-slate-200 text-[12px]">{data.orders}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#salesGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>'''

if target in content:
    content = content.replace(target, replacement, 1)
    with open('src/pages/Dashboard.tsx', 'w') as f:
        f.write(content)
    print('SUCCESS')
else:
    print('TARGET NOT FOUND')
