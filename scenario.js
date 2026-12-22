// Saved scenario and disposable playground. No external services.
const STORAGE_KEY = 'sofia-cashflow-stable-v3';
const clone = value => JSON.parse(JSON.stringify(value));
const FINANCIAL_FIELDS = ['price', 'down', 'terms', 'rgType', 'rgValue', 'rgMonths'];
const financialTerms = c => Object.fromEntries(FINANCIAL_FIELDS.map(key => [key, c[key]]));
const termsAt = (c, month) => financialTerms(c);
const compositionAt = (p, month) => p.composition;
const dataKey = model => JSON.stringify({start: model.start, cutoff: model.cutoff, monthCount: model.monthCount, units: model.units, products: model.products, nextIds: model.nextIds});
let storageError = '';
const serverMode = typeof window !== 'undefined' && Boolean(window.PORTAL_BOOTSTRAP);
let mainState = serverMode ? clone(window.PORTAL_BOOTSTRAP.model) : undefined;
let playground = null;
let baseKey = '';
let historicalUnlocked = false;
let activeView = 'breakdown';
let projectionSettings = { rate: 10, monthlyRates: {} };
function notifyUser(message) { field('appNotice').textContent = message; }
function freezeHistorical(model) {
  model.products.forEach(p => { p.monthComposition = {}; p.conditions.forEach(c => { c.monthTerms = {}; }); });
}

try {
  const saved = serverMode ? null : JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved && saved.schema === 1 && saved.model?.products && saved.model?.units) mainState = saved.model;
} catch (error) { storageError = 'No se pudo leer el guardado local: ' + error.message; }
if (!mainState) {
  mainState = clone(state);
  Object.assign(mainState, { start: '2025-01', cutoff: 22, monthCount: 36 });
  mainState.products.forEach(p => p.conditions.forEach(c => { c.sales = [...Array(12).fill(0), ...c.sales]; }));
  // A clearly labelled sample lets the first simulation demonstrate 10 → 11 → 12.1.
  mainState.products[0].conditions[0].sales[22] = 10;
  mainState.products[0].conditions[0].sales = Array.from({length: 23}, (_, i) => mainState.products[0].conditions[0].sales[i] || 0);
}
// Rebase indexes without changing any existing calendar dates or commitments.
function fixModelStart(model) {
  const [year, month] = (model.start || '2026-01').split('-').map(Number);
  const offset = (year - 2025) * 12 + month - 1;
  if (offset < 0) throw new Error('El modelo contiene fechas anteriores a enero de 2025.');
  if (offset > 0) {
    const shiftMap = values => Object.fromEntries(Object.entries(values || {}).map(([m, value]) => [Number(m) + offset, value]));
    model.products.forEach(p => {
      p.monthComposition = shiftMap(p.monthComposition);
      p.conditions.forEach(c => {
        c.sales = [...Array(offset).fill(0), ...c.sales];
        c.monthTerms = shiftMap(c.monthTerms);
      });
    });
    if (model.forecastSettings) {
      model.forecastSettings.monthlyRates = shiftMap(model.forecastSettings.monthlyRates || model.forecastSettings.overrides);
      delete model.forecastSettings.overrides;
    }
    model.cutoff += offset;
    model.monthCount += offset;
  }
  model.start = '2025-01';
  return model;
}
fixModelStart(mainState);
freezeHistorical(mainState);
state = mainState;
let persistedKey = '';
function writeModel(model) {
  if (serverMode) return true;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({schema: 1, model}));
    persistedKey = dataKey(model);
    storageError = '';
    return true;
  } catch (error) {
    storageError = 'No se pudo guardar en este navegador. Los datos permanecen en memoria. ' + error.message;
    notifyUser(storageError);
    return false;
  }
}
function monthValue(index, model = state) {
  const [year, month] = model.start.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + index, 1));
  return date.toISOString().slice(0, 7);
}
function monthLabel(index) {
  return new Intl.DateTimeFormat('es-MX', {month: 'short', year: 'numeric', timeZone: 'UTC'}).format(new Date(monthValue(index) + '-01T00:00:00Z'));
}
function visibleMonthCount(model = state) {
  let end = projectionEnd(model);
  model.products.forEach(p => p.conditions.forEach(c => c.sales.forEach((count, m) => {
    if (!(count > 0)) return;
    const terms = termsAt(c, m);
    const financing = terms.down < 100 ? Number(terms.terms) : 0;
    const rent = terms.rgValue > 0 ? Number(terms.rgMonths) : 0;
    end = Math.max(end, m + Math.max(financing, rent) + 1);
  })));
  return end;
}
const decimal = value => new Intl.NumberFormat('es-MX', {maximumFractionDigits: 6}).format(value || 0);
function realUsage(unitId) {
  return state.products.reduce((sum, p) => sum + p.conditions.reduce((subtotal, c) =>
    subtotal + c.sales.reduce((used, sales, m) => used + (m <= state.cutoff ? (sales || 0) *
      compositionAt(p, m).filter(part => part.unitId === unitId).reduce((quantity, part) => quantity + part.quantity, 0) : 0), 0), 0), 0);
}
function renderMonthHeading(i) {
  const recorded = state.products.some(p => p.conditions.some(c => c.sales[i] !== undefined || c.monthTerms?.[i]));
  const settings = state === playground ? projectionSettings : state.forecastSettings;
  const rate = settings?.monthlyRates?.[i] ?? settings?.overrides?.[i] ?? settings?.rate;
  const isTail = i >= projectionEnd(state);
  const growth = i <= state.cutoff || isTail ? '<span aria-label="Sin proyección de ventas">—</span>' :
    state === playground ? `<input class="monthly-growth" data-growth-month="${i}" type="number" min="-100" max="10000" step="any" value="${rate ?? 10}" aria-label="Crecimiento de ${escapeHtml(monthLabel(i))} (%)"><span>%</span>` :
    `<span>${rate === undefined ? '—' : decimal(rate) + '%'}</span>`;
  return `<th class="${i <= state.cutoff ? 'history-cell' : 'forecast-cell'}"><div class="growth-control">${growth}</div>${escapeHtml(monthLabel(i))}<span class="month-kind">${i <= state.cutoff ? 'Histórico · real' : isTail ? 'Cobranza / RG pendiente' : playground && state === playground ? 'Provisional' : recorded ? 'Proyección guardada' : 'Futuro · sin proyección'}</span></th>`;
}
function renderSaleCell(p, c, i) {
  const historical = i <= state.cutoff;
  const editable = state === playground ? !historical && i < projectionEnd(state) : historical && historicalUnlocked;
  return `<td class="${historical ? 'history-cell' : 'forecast-cell'}">${editable
    ? `<input class="sales-input" type="number" min="0" step="${historical ? '1' : 'any'}" value="${c.sales[i] || 0}" data-product-id="${p.id}" data-condition-id="${c.id}" data-month="${i}" aria-label="Ventas ${escapeHtml(c.name)}, ${escapeHtml(monthLabel(i))}">`
    : `<span title="${historical ? 'Registro real protegido' : 'Edita esta estimación en el playground'}">${decimal(c.sales[i])}</span>`}</td>`;
}

// The same financial formulas now read the terms of each sale's own month.
calcCondition = function(c, months = visibleMonthCount(state)) {
  const out = {sales: [], real: [], down: [], financed: [], collection: [], rg: [], cash: [], final: []};
  for (let t = 0; t < months; t++) {
    const saleTerms = termsAt(c, t);
    const sales = Number(c.sales[t] || 0);
    const real = sales * saleTerms.price;
    const down = real * saleTerms.down / 100;
    let collection = 0, rg = 0;
    for (let s = 0; s < t; s++) {
      const cohort = termsAt(c, s), age = t - s, count = Number(c.sales[s] || 0);
      if (age <= cohort.terms && cohort.terms > 0) collection += count * cohort.price * (1 - cohort.down / 100) / cohort.terms;
      if (age <= cohort.rgMonths) rg += count * (cohort.rgType === 'fixed' ? cohort.rgValue : cohort.price * cohort.rgValue / 100 / 12);
    }
    out.sales[t] = sales; out.real[t] = real; out.down[t] = down; out.financed[t] = real - down;
    out.collection[t] = collection; out.rg[t] = rg; out.cash[t] = down + collection; out.final[t] = down + collection - rg;
  }
  return out;
};
inventoryRows = function(products = state.products, units = state.units) {
  return units.map(unit => {
    let used = 0;
    products.forEach(p => p.conditions.forEach(c => c.sales.forEach((count, m) => {
      used += (count || 0) * compositionAt(p, m).filter(part => part.unitId === unit.id).reduce((a, part) => a + part.quantity, 0);
    })));
    return {...unit, used, available: Math.max(0, unit.stock - used)};
  });
};
validateInventory = function(products = state.products, units = state.units) {
  if (units.some(u => !Number.isSafeInteger(u.stock) || u.stock < 0)) return 'El stock debe ser entero y no negativo.';
  for (const p of products) {
    for (const composition of [p.composition, ...Object.values(p.monthComposition || {})]) {
      if (!composition.length || new Set(composition.map(x => x.unitId)).size !== composition.length ||
          composition.some(x => !units.some(u => u.id === x.unitId) || !Number.isSafeInteger(x.quantity) || x.quantity < 1)) return 'La composición requiere destinos válidos y cantidades enteras positivas.';
    }
    if (p.conditions.some(c => c.sales.some((n, m) => n !== null && (!Number.isFinite(n) || n < 0 || n > Number.MAX_SAFE_INTEGER || (m <= state.cutoff && !Number.isInteger(n)))))) return 'Las ventas reales deben ser enteras; las proyecciones admiten decimales no negativos.';
  }
  return inventoryRows(products, units).filter(u => !Number.isFinite(u.used) || u.used > u.stock + 1e-7)
    .map(u => `${u.name}: se requieren ${decimal(u.used)} fracciones y hay ${decimal(u.stock)} en stock.`).join('\n');
};
setSale = function(productId, conditionId, month, value) {
  if (state === playground && month <= state.cutoff) return 'El playground no permite modificar históricos.';
  if (state === mainState && (month > state.cutoff || !historicalUnlocked)) return 'Edita las proyecciones en el playground. Los históricos requieren aceptar la advertencia.';
  if (!Number.isFinite(value) || value < 0 || (month <= state.cutoff && !Number.isInteger(value))) return 'Cantidad inválida: usa enteros en históricos y decimales no negativos en proyecciones.';
  const p = state.products.find(x => x.id === productId), c = p.conditions.find(x => x.id === conditionId);
  const sales = Array.from({length: Math.max(month + 1, c.sales.length)}, (_, i) => i === month ? value : (c.sales[i] || 0));
  const candidate = {...p, conditions: p.conditions.map(x => x === c ? {...x, sales} : x)};
  const error = validateInventory(state.products.map(x => x === p ? candidate : x));
  if (error) return error;
  c.sales = sales;
  return '';
};

const previousRender = render;
render = function() {
  previousRender();
  field('boardMode').textContent = state === playground ? 'Playground · cambios provisionales' : 'Tablero principal · guardado local';
  field('timelineSummary').textContent = `Inicio: ${monthLabel(0)} · Históricos hasta ${monthLabel(state.cutoff)} · Futuro desde ${monthLabel(state.cutoff + 1)}. Los datos se conservan en este navegador.`;
  field('playgroundControls').hidden = state !== playground;
  field('openScenario').hidden = state === playground;
  field('unlockHistory').hidden = state === playground || historicalUnlocked;
  field('lockHistory').hidden = state === playground || !historicalUnlocked;
  field('configureDates').hidden = state === playground;
  field('projectionUntil').value = monthValue(projectionEnd(state) - 1);
  field('projectionUntil').min = monthValue(state.cutoff + 1);
  field('horizonLabel').textContent = 'Ene 2025 → ' + monthLabel(visibleMonthCount(state) - 1);
  field('inventoryRows').innerHTML = inventoryRows().map(u => {
    const real = realUsage(u.id);
    return `<tr><td>${escapeHtml(u.name)}</td><td>${decimal(u.stock)}</td><td>${decimal(real)}</td><td>${decimal(u.used-real)}</td><td>${decimal(u.stock-real)}</td><td class="available-count">${decimal(u.available)}</td><td><button class="btn" data-stock-editor="${u.id}">Editar unidad</button></td></tr>`;
  }).join('');
  document.querySelectorAll('[data-stock-editor]').forEach(button => button.addEventListener('click', () => openUnitEditor(Number(button.dataset.stockEditor))));
  document.querySelectorAll('[data-growth-month]').forEach(input => input.addEventListener('change', () => {
    const m = Number(input.dataset.growthMonth);
    const error = setMonthlyGrowth(m, input.value === '' || input.validity.badInput ? NaN : Number(input.value));
    if (error) input.value = projectionSettings.monthlyRates[m] ?? projectionSettings.rate;
    notifyUser(error || 'Crecimiento actualizado desde ' + monthLabel(m) + '. Los porcentajes de los demás meses se conservaron.');
  }));
  if (state !== playground && dataKey(mainState) !== persistedKey) writeModel(mainState);
};
const originalShowView = showView;
showView = function(view) {
  if (view === 'playground') { enterPlayground(); return; }
  if (view === 'breakdown') { state = mainState; historicalUnlocked = false; }
  activeView = view;
  originalShowView(view);
  field('showPlayground').setAttribute('aria-pressed', String(state === playground));
  render();
};
function enterPlayground() {
  if (!playground) {
    playground = clone(mainState);
    freezeHistorical(playground);
    baseKey = dataKey(mainState);
    const savedSettings = mainState.forecastSettings || {rate: 10};
    projectionSettings = {rate: savedSettings.rate, monthlyRates: clone(savedSettings.monthlyRates || savedSettings.overrides || {})};
    for (let m = playground.cutoff + 1; m < projectionEnd(playground); m++) projectionSettings.monthlyRates[m] ??= projectionSettings.rate;
    field('forecastRate').value = projectionSettings.rate;
  }
  state = playground;
  historicalUnlocked = false;
  activeView = 'playground';
  originalShowView('breakdown');
  field('showBreakdown').setAttribute('aria-pressed', 'false');
  field('showPlayground').setAttribute('aria-pressed', 'true');
  detailDepth = 5;
  field('detailLevel').value = '5';
  render();
}
field('showPlayground').addEventListener('click', enterPlayground);
field('openScenario').addEventListener('click', enterPlayground);
function validRate(value) { return Number.isFinite(value) && value >= -100 && value <= 10000; }
function projectionEnd(model) {
  let end = Math.max(model.monthCount, model.cutoff + 2);
  model.products.forEach(p => p.conditions.forEach(c => c.sales.forEach((count, m) => {
    if (count > 0) end = Math.max(end, m + 1);
  })));
  return end;
}
function changeProjectionEnd(value) {
  if (state !== playground) return 'Modifica el periodo en el playground.';
  if (!/^\d{4}-\d{2}$/.test(value)) return 'Indica un mes y un año válidos.';
  const [year, month] = value.split('-').map(Number);
  const index = (year - 2025) * 12 + month - 1;
  if (month < 1 || month > 12 || index <= state.cutoff) return 'La fecha final debe ser posterior al corte histórico.';
  const lastSale = Math.max(state.cutoff, ...state.products.flatMap(p => p.conditions.map(c => c.sales.reduce((last, count, m) => count > 0 ? m : last, -1))));
  if (index < lastSale) return 'Hay ventas registradas después de ese mes. Ajusta esas ventas antes de reducir el periodo.';
  playground.monthCount = index + 1;
  for (let m = playground.cutoff + 1; m <= index; m++) projectionSettings.monthlyRates[m] ??= projectionSettings.rate;
  render();
  return '';
}
field('projectionUntil').addEventListener('change', () => {
  const error = changeProjectionEnd(field('projectionUntil').value);
  if (error) field('projectionUntil').value = monthValue(projectionEnd(state) - 1);
  notifyUser(error || 'Periodo actualizado. Captura ventas o aplica el porcentaje global para proyectar los meses añadidos.');
});
field('extendProjection').addEventListener('click', () => {
  const error = changeProjectionEnd(monthValue(projectionEnd(state) + 11));
  notifyUser(error || 'Se agregaron 12 meses disponibles para proyectar. Los cobros y rentas extenderán la tabla según corresponda.');
});
function recalculateProjection(settings, startMonth) {
  if (state !== playground) return 'Abre el playground.';
  const candidate = clone(playground);
  const entries = candidate.products.flatMap(p => p.conditions.map(c => ({p, c})));
  if (!entries.length) return 'No hay condiciones para proyectar.';
  const end = projectionEnd(candidate);
  entries.forEach(({c}) => {
    c.sales = Array.from({length: end}, (_, m) => m >= startMonth ? 0 : (c.sales[m] || 0));
  });
  for (let m = startMonth; m < end; m++) {
    const rate = settings.monthlyRates[m] ?? settings.rate;
    if (!validRate(rate)) return 'Porcentaje inválido.';
    const previousTotal = entries.reduce((sum, {c}) => sum + (c.sales[m - 1] || 0), 0);
    const projectedTotal = previousTotal * (1 + rate / 100);
    const demands = entries.map(({c}) => previousTotal > 0 ? projectedTotal * (c.sales[m - 1] || 0) / previousTotal : 0);
    const inventory = inventoryRows(candidate.products, candidate.units);
    let stockFactor = 1;
    for (const unit of inventory) {
      const needed = entries.reduce((sum, {p}, i) => sum + demands[i] *
        compositionAt(p, m).filter(part => part.unitId === unit.id).reduce((n, part) => n + part.quantity, 0), 0);
      if (needed > 0) stockFactor = Math.min(stockFactor, unit.available / needed);
    }
    entries.forEach(({c}, i) => {
      c.sales[m] = Math.floor(demands[i] * stockFactor * 1e6 + 1e-8) / 1e6;
    });
  }
  const error = validateInventory(candidate.products, candidate.units);
  if (error) return error;
  playground.products = candidate.products;
  projectionSettings = settings;
  render();
  return '';
}
function applyGrowth(rate) {
  if (state !== playground) return 'Abre el playground.';
  if (!validRate(rate)) return 'Indica un porcentaje entre -100 y 10000.';
  const settings = {rate, monthlyRates: {}};
  for (let m = playground.cutoff + 1; m < projectionEnd(playground); m++) settings.monthlyRates[m] = rate;
  return recalculateProjection(settings, playground.cutoff + 1);
}
function setMonthlyGrowth(month, rate) {
  if (state !== playground) return 'Abre el playground.';
  if (!Number.isInteger(month) || month <= playground.cutoff || month >= projectionEnd(playground)) return 'Selecciona un mes futuro visible.';
  if (!validRate(rate)) return 'Indica un porcentaje entre -100 y 10000.';
  const settings = clone(projectionSettings);
  settings.monthlyRates[month] = rate;
  return recalculateProjection(settings, month);
}
field('applyForecast').addEventListener('click', () => {
  const rate = field('forecastRate').value === '' ? NaN : Number(field('forecastRate').value);
  const error = applyGrowth(rate);
  notifyUser(error || 'Porcentaje global aplicado a todos los meses futuros y todas las condiciones. Puedes ajustar las casillas sobre cada mes.');
});
function historyKey(model) {
  return JSON.stringify(model.products.flatMap(p => p.conditions.map(c => ({
    productId:p.id, conditionId:c.id,
    months: Array.from({length:model.cutoff + 1}, (_, m) => ({sales:c.sales[m] || 0, ...(c.sales[m]>0?{terms:termsAt(c,m), composition:compositionAt(p,m)}:{})}))
  }))));
}
function saveProjection() {
  if (!playground) return 'No hay simulación.';
  if (dataKey(mainState) !== baseKey) return 'El tablero principal cambió. Descarta la simulación y abre otra con los datos actualizados.';
  const restricted = {...playground, products: mainState.products.map(p => {
    const draftP = playground.products.find(x => x.id === p.id);
    return {...draftP, conditions:p.conditions.map(c => draftP.conditions.find(x => x.id === c.id))};
  })};
  if (historyKey(restricted) !== historyKey(mainState)) return 'La simulación contiene cambios históricos; no se guardó.';
  const error = validateInventory(playground.products, mainState.units);
  if (error) return error;
  const candidate = clone(playground);
  candidate.units = clone(mainState.units);
  candidate.forecastSettings = clone(projectionSettings);
  // Forecasts are committed only by this explicit action.
  if (!writeModel(candidate)) return storageError;
  mainState = candidate; state = mainState; playground = null; historicalUnlocked = false;
  originalShowView('breakdown'); field('showPlayground').setAttribute('aria-pressed','false');
  render();
  return '';
}
field('saveScenario').addEventListener('click', () => {
  if (serverMode) { window.portalSaveProjection(); return; }
  notifyUser(saveProjection() || 'Proyección guardada en el tablero principal y en este navegador. Los históricos se conservaron.');
});
field('discardScenario').addEventListener('click', () => {
  playground = null; state = mainState; showView('breakdown');
  notifyUser('Simulación descartada. Se conservan los datos guardados del tablero principal.');
});

field('unlockHistory').addEventListener('click', () => { field('historyConsent').checked = false; field('historyDialog').showModal(); });
field('cancelHistory').addEventListener('click', () => field('historyDialog').close());
field('acceptHistory').addEventListener('click', () => {
  if (!field('historyConsent').checked) return;
  state = mainState; historicalUnlocked = true; field('historyDialog').close();
  detailDepth = 5; field('detailLevel').value = '5'; render();
  notifyUser('Corrección histórica habilitada. Las ventas reales requieren enteros y se guardan localmente. Pulsa «Terminar corrección» al finalizar.');
});
field('lockHistory').addEventListener('click', () => { historicalUnlocked = false; render(); notifyUser('Históricos protegidos de nuevo.'); });
field('configureDates').addEventListener('click', () => {
  field('modelStart').value = mainState.start; field('modelCutoff').value = monthValue(mainState.cutoff, mainState); field('datesError').textContent = ''; field('datesDialog').showModal();
});
field('cancelDates').addEventListener('click', () => field('datesDialog').close());
field('datesForm').addEventListener('submit', event => {
  event.preventDefault();
  // Advancing a cutoff requires an actuals/reconciliation workflow, not a calendar-only conversion.
  field('datesError').textContent = 'En esta demo el corte permanece en ' + monthValue(mainState.cutoff, mainState) + '. El cierre de nuevos meses requiere registrar sus ventas reales; no se convierten proyecciones automáticamente.';
});

// A condition owns one configuration; existing sales keep referencing it.
const hasSales = c => c.sales.some(n => Number(n)>0);
function mayCorrectSales() { return state===mainState && historicalUnlocked; }
function handleScenarioCondition() {
  if(!editingCondition)return false;
  if(!field('conditionForm').reportValidity())return true;
  const c=state.products.find(p=>p.id===editingCondition.productId).conditions.find(c=>c.id===editingCondition.conditionId);
  const name=field('conditionName').value.trim();
  if(!name){field('formError').textContent='Escribe un nombre.';return true;}
  const terms=Object.fromEntries(FINANCIAL_FIELDS.map(key=>[key,key==='rgType'?field('conditionRgType').value:Number(field('condition'+key[0].toUpperCase()+key.slice(1)).value)]));
  if(terms.down===100)terms.terms=0;
  if(hasSales(c)&&JSON.stringify(terms)!==JSON.stringify(financialTerms(c))&&!mayCorrectSales()){
    field('formError').textContent='Esta condición tiene ventas asociadas. Crea otra condición para ofrecer términos diferentes. Para corregir un error, acepta primero la advertencia en el tablero principal.';return true;
  }
  Object.assign(c,terms,{name});
  field('conditionDialog').close();render();
  notifyUser('Condición actualizada. Guarda los cambios del tablero o la proyección para conservarla.');
  return true;
}
function validateProductEdit(existing,composition) {
  if(existing && existing.conditions.some(hasSales) && JSON.stringify(existing.composition)!==JSON.stringify(composition) && !mayCorrectSales())
    return 'Este producto tiene ventas. Crea otro producto para una composición diferente o acepta la advertencia para corregir los registros asociados.';
  return '';
}
const originalOpenUnit=openUnitEditor;
openUnitEditor=function(id=null) {
  if(state===playground){notifyUser('El playground utiliza el inventario guardado. Vuelve al tablero principal para modificarlo y después inicia una simulación nueva.');return;}
  originalOpenUnit(id);
};
field('conditionForm').querySelector('p.subtitle').textContent='Una configuración por condición. Si tiene ventas, crea otra condición para ofrecer términos diferentes.';
field('productForm').querySelector('p.subtitle').textContent='Una composición por producto. Si tiene ventas, crea otro producto para una combinación diferente.';
document.querySelector('.eyebrow').textContent='Modelo de ventas · demo de escenarios';
document.querySelector('.inventory-table thead').innerHTML='<tr><th>Destino</th><th>Stock total</th><th>Ventas reales</th><th>Proyectadas</th><th>Disponible real</th><th>Saldo del escenario</th><th>Acciones</th></tr>';
document.querySelector('#inventoryView .subtitle').textContent='Las ventas reales consumen inventario. Las proyecciones estiman su uso futuro y limitan el saldo del escenario; no equivalen a ventas reales.';
document.querySelector('#breakdownView .panel-head p').textContent='Agrupación por producto y condición de venta. Cada mes registra la cantidad de contratos vendidos.';
document.querySelector('#catalogView .subtitle').textContent='Estos valores son los que se guardan y se usan en todos los cálculos de la condición.';
render();
notifyUser(storageError || 'Inicio fijo: enero de 2025. Se conservaron las fechas de los registros existentes. En el playground puedes ampliar la proyección; el final de la tabla incluye los cobros y rentas pendientes.');
