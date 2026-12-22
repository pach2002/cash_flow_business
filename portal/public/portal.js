(() => {
  if (!window.PORTAL_BOOTSTRAP) return;
  let revision = window.PORTAL_BOOTSTRAP.revision;
  let savedKey = dataKey(mainState);
  let busy = false;
  let selectedSnapshot = null;
  let pendingHistoricalConsent = false;
  const bar = document.createElement('div');
  bar.className = 'scenario-bar';
  bar.innerHTML = '<strong>Base de datos · XAMPP</strong><p id="serverStatus" role="status"></p><div class="actions"><button class="btn" id="serverSnapshots">Escenarios guardados</button><button class="btn primary" id="serverSave">Guardar versión</button></div>';
  field('timelineBar').after(bar);
  const dialog = document.createElement('dialog');
  dialog.id = 'snapshotsDialog';
  dialog.setAttribute('aria-labelledby','snapshotTitle');
  dialog.innerHTML = '<h2 id="snapshotTitle">Escenarios guardados</h2><p>Cada guardado conserva el estado anterior y el nuevo. Restaurar recupera toda la configuración de esa copia y conserva el estado reemplazado.</p><div id="snapshotList"></div><hr><p id="snapshotSelection">Selecciona una copia.</p><label><input type="checkbox" id="restoreConsent"> Entiendo que se reemplazarán los datos vigentes y acepto la corrección de históricos si esta copia los modifica.</label><p id="snapshotError" class="error-message" role="alert"></p><div class="actions"><button type="button" class="btn" id="closeSnapshots">Cerrar</button><button type="button" class="btn primary" id="restoreSnapshot">Restaurar copia seleccionada</button></div>';
  document.body.appendChild(dialog);
  const coreRender = render;
  function status() {
    document.querySelectorAll('main, dialog').forEach(element => { element.inert = busy; });
    const changed = dataKey(mainState) !== savedKey;
    field('serverStatus').textContent = busy ? 'Guardando…' : 'Revisión '+revision+' · '+(changed ? 'Hay cambios pendientes en el tablero.' : 'Tablero sincronizado con MariaDB.')+(playground ? ' Hay una simulación provisional.' : '');
    field('serverSave').disabled = busy || state === playground;
    field('saveScenario').disabled = busy;
    field('restoreSnapshot').disabled = busy || selectedSnapshot === null;
    field('boardMode').textContent = state === playground ? 'Playground · cambios provisionales' : 'Tablero principal · MariaDB';
    field('timelineSummary').textContent = 'Inicio fijo: enero de 2025 · Históricos hasta '+monthLabel(state.cutoff)+' · Guardado en la base de datos al confirmar.';
  }
  render = function() { coreRender(); status(); };
  async function api(payload = null, action = 'load') {
    const response = await fetch('api/model.php' + (payload ? '' : '?action=' + action), payload
      ? {method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':window.PORTAL_BOOTSTRAP.csrf},body:JSON.stringify(payload)}
      : {cache:'no-store'});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Error de conexión con el servidor.');
    return data;
  }
  function accept(data) {
    mainState = clone(data.model);
    freezeHistorical(mainState);
    state = mainState;
    revision = data.revision;
    savedKey = dataKey(mainState);
    playground = null;
    historicalUnlocked = false;
    pendingHistoricalConsent = false;
    activeView = 'breakdown';
    originalShowView('breakdown');
    field('showPlayground').setAttribute('aria-pressed','false');
    render();
  }
  async function save(mode, previous = null) {
    if (busy) return;
    if (mode === 'projection' && !playground) return;
    if (mode === 'projection' && (dataKey(mainState) !== baseKey || dataKey(mainState) !== savedKey)) {
      notifyUser('Guarda primero los cambios del tablero y abre una simulación nueva.');return;
    }
    busy=true;status();
    try {
      const accepted = (mode === 'main' || mode === 'direct') && (historicalUnlocked || pendingHistoricalConsent);
      if (accepted) await api({action:'accept-history',accepted:true});
      const direct = mode === 'direct';
      const model = clone(mode === 'projection' ? playground : mainState);
      if (mode === 'projection') model.forecastSettings = clone(projectionSettings);
      const data = await api({action:'save',model,revision,mode:direct?'main':mode,createVersion:!direct,acceptHistory:accepted,name:mode==='projection'?'Proyección del playground':direct?'Cambio directo del tablero':'Guardar versión'});
      if (direct) {
        mainState = clone(data.model); state = mainState; revision = data.revision; savedKey = dataKey(mainState); render();
        notifyUser('Cambio guardado directamente en MariaDB.');
      } else {
        accept(data);
        notifyUser('Versión guardada en MariaDB. Se conservó una copia anterior y el nuevo estado.');
      }
    } catch(error) {
      if (direct && previous) { mainState = clone(previous); state = mainState; render(); }
      notifyUser(error.message + ' Tus cambios siguen en pantalla; no se guardó una versión parcial.');
    } finally { busy=false;status(); }
  }
  window.portalSaveProjection = () => save('projection');
  window.portalSaveDirect = previous => save('direct', previous);
  field('serverSave').addEventListener('click',()=>save('main'));
  field('acceptHistory').addEventListener('click',()=>{
    if(field('historyConsent').checked)pendingHistoricalConsent=true;
  });
  field('serverSnapshots').addEventListener('click',async()=>{
    selectedSnapshot=null;field('snapshotSelection').textContent='Selecciona una copia.';
    field('restoreConsent').checked=false;field('snapshotError').textContent='';
    field('snapshotList').textContent='Cargando copias…';dialog.showModal();status();
    try {
      const data=await api(null,'scenarios');
      field('snapshotList').innerHTML=data.scenarios.length?data.scenarios.map(s=>'<p><button class="btn" data-snapshot="'+Number(s.id)+'">#'+Number(s.id)+' · '+escapeHtml(s.name)+'</button> <small>'+escapeHtml(s.created_at)+' UTC</small></p>').join(''):'Todavía no hay copias. Se crearán al guardar los primeros cambios.';
      field('snapshotList').querySelectorAll('[data-snapshot]').forEach(button=>button.addEventListener('click',()=>{
        selectedSnapshot=Number(button.dataset.snapshot);
        field('snapshotSelection').textContent='Copia seleccionada: #'+selectedSnapshot;
        status();
      }));
    }catch(error){field('snapshotError').textContent=error.message;}
  });
  field('closeSnapshots').addEventListener('click',()=>dialog.close());
  field('restoreSnapshot').addEventListener('click',async()=>{
    if(busy||selectedSnapshot===null)return;
    if(playground||dataKey(mainState)!==savedKey){field('snapshotError').textContent='Guarda o descarta tus cambios pendientes antes de restaurar.';return;}
    if(!field('restoreConsent').checked){field('snapshotError').textContent='Debes aceptar la advertencia para restaurar.';return;}
    busy=true;status();
    try{
      await api({action:'accept-history',accepted:true});
      const data=await api({action:'restore',scenarioId:selectedSnapshot,revision,acceptHistory:true,name:'Restauración de copia #'+selectedSnapshot});
      accept(data);dialog.close();notifyUser('Escenario restaurado. Se conservaron las copias anteriores.');
    }catch(error){field('snapshotError').textContent=error.message;}
    finally{busy=false;status();}
  });
  window.addEventListener('beforeunload',event=>{
    if(playground||dataKey(mainState)!==savedKey){event.preventDefault();event.returnValue='';}
  });
  document.querySelector('.eyebrow').textContent='Flujo de ventas · portal PHP';
  render();
  notifyUser('Conectado a MariaDB. Los cambios de catálogo se guardan directamente; usa «Guardar versión» para crear una copia y «Guardar proyección» para publicar el playground.');
})();
