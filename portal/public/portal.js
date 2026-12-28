(() => {
  if (!window.PORTAL_BOOTSTRAP) return;
  let revision = window.PORTAL_BOOTSTRAP.revision;
  let savedKey = dataKey(mainState);
  let busy = false;
  let selectedSnapshot = null;
  let pendingHistoricalConsent = false;
  let operationLabel = 'nueva versión';
  field('timelineActions').insertAdjacentHTML('beforeend','<button class="btn" id="serverSnapshots">Historial de versiones</button><button class="btn primary" id="serverSave">Guardar versión</button>');
  field('saveScenario').hidden = true;
  const dialog = document.createElement('dialog');
  dialog.id = 'snapshotsDialog';
  dialog.setAttribute('aria-labelledby','snapshotTitle');
  dialog.innerHTML = '<h2 id="snapshotTitle">Historial de versiones</h2><p>Consulta las versiones guardadas y restaura una configuración completa cuando sea necesario.</p><div id="snapshotList"></div><hr><p id="snapshotSelection">Selecciona una versión.</p><label><input type="checkbox" id="restoreConsent"> Entiendo que se reemplazarán los datos vigentes y acepto la corrección de históricos si esta versión los modifica.</label><p id="snapshotError" class="error-message" role="alert"></p><div class="actions"><button type="button" class="btn" id="closeSnapshots">Cerrar</button><button type="button" class="btn primary" id="restoreSnapshot">Restaurar versión seleccionada</button></div>';
  document.body.appendChild(dialog);
  const nameDialog = document.createElement('dialog');
  nameDialog.innerHTML = '<form method="dialog"><h2>Guardar versión</h2><label>Descripción de esta versión<input id="versionDescription" maxlength="110" required></label><p id="versionError" class="error-message" role="alert"></p><div class="actions"><button class="btn" value="cancel">Cancelar</button><button class="btn primary" value="save">Guardar</button></div></form>';
  document.body.appendChild(nameDialog);
  function askDescription() { return new Promise(resolve => { nameDialog.querySelector('form').reset(); field('versionError').textContent=''; nameDialog.showModal(); nameDialog.addEventListener('close',()=>resolve(nameDialog.returnValue==='save'?field('versionDescription').value.trim():null),{once:true}); }); }
  const coreRender = render;
  function status() {
    document.querySelectorAll('main, dialog').forEach(element => { element.inert = busy; });
    const changed = dataKey(mainState) !== savedKey;
    field('serverStatus').textContent = busy ? 'Guardando '+operationLabel+'…' : 'Revisión '+revision+' · '+(changed || playground ? 'Hay cambios pendientes.' : 'Lista para guardar una nueva versión.');
    field('serverSave').disabled = busy;
    field('saveScenario').disabled = busy;
    field('restoreSnapshot').disabled = busy || selectedSnapshot === null;
    field('boardMode').textContent = 'Control de versión';
    field('timelineSummary').textContent = 'Inicio fijo: enero de 2025 · Históricos hasta '+monthLabel(state.cutoff)+' · '+(playground ? 'Cambios futuros pendientes.' : 'Versión actual del tablero.');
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
    field('forecastRate').value = mainState.forecastSettings?.rate ?? 10;
    playground = null;
    historicalUnlocked = false;
    pendingHistoricalConsent = false;
    activeView = 'breakdown';
    originalShowView('breakdown');
    render();
  }
  async function save(mode, previous = null) {
    if (busy) return;
    let description = null;
    if (mode !== 'direct') { description=await askDescription(); if(description===null)return; if(!description){notifyUser('Escribe una descripción antes de guardar la versión.');return;} }
    if (mode === 'projection' && !playground) return;
    if (mode === 'projection' && (dataKey(mainState) !== baseKey || dataKey(mainState) !== savedKey)) {
      notifyUser('Guarda primero los cambios del tablero y abre una simulación nueva.');return;
    }
    operationLabel = mode === 'direct' ? 'cambio' : 'nueva versión';
    busy=true;status();
    try {
      const accepted = (mode === 'main' || mode === 'direct') && (historicalUnlocked || pendingHistoricalConsent);
      if (accepted) await api({action:'accept-history',accepted:true});
      const direct = mode === 'direct';
      const model = clone(mode === 'projection' ? playground : mainState);
      if (mode === 'projection') model.forecastSettings = clone(projectionSettings);
      const data = await api({action:'save',model,revision,mode:direct?'main':mode,createVersion:!direct,acceptHistory:accepted,name:direct?'[TÉCNICO] Cambio directo del tablero':'[USUARIO] '+description});
      if (direct) {
        mainState = clone(data.model); state = mainState; revision = data.revision; savedKey = dataKey(mainState); render();
        notifyUser('Cambio guardado directamente.');
      } else {
        accept(data);
        notifyUser('Nueva versión guardada. Se conservó la versión anterior y el nuevo estado.');
      }
    } catch(error) {
      if (direct && previous) { mainState = clone(previous); state = mainState; render(); }
      notifyUser(error.message + ' Tus cambios siguen en pantalla; no se guardó una versión parcial.');
    } finally { busy=false;operationLabel='nueva versión';status(); }
  }
  window.portalSaveProjection = () => save(playground?'projection':'main');
  window.portalSaveDirect = previous => save('direct', previous);
  field('serverSave').addEventListener('click',()=>save(playground?'projection':'main'));
  field('acceptHistory').addEventListener('click',()=>{
    if(field('historyConsent').checked)pendingHistoricalConsent=true;
  });
  field('serverSnapshots').addEventListener('click',async()=>{
    selectedSnapshot=null;field('snapshotSelection').textContent='Selecciona una versión.';
    field('restoreConsent').checked=false;field('snapshotError').textContent='';
    field('snapshotList').textContent='Cargando copias…';dialog.showModal();status();
    try {
      const data=await api(null,'scenarios');
      const visible=data.scenarios.filter(s=>!s.name.startsWith('[TÉCNICO]')&&!s.name.startsWith('Estado anterior a '));
      field('snapshotList').innerHTML=visible.length?visible.map(s=>'<p><button class="btn" data-snapshot="'+Number(s.id)+'">#'+Number(s.id)+' · '+escapeHtml(s.name.replace(/^\[USUARIO\] /,''))+'</button> <small>'+escapeHtml(s.created_at)+' UTC</small></p>').join(''):'Todavía no hay versiones guardadas.';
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
      const data=await api({action:'restore',scenarioId:selectedSnapshot,revision,acceptHistory:true,name:'[USUARIO] Restauración de versión #'+selectedSnapshot});
      accept(data);dialog.close();notifyUser('Escenario restaurado. Se conservaron las copias anteriores.');
    }catch(error){field('snapshotError').textContent=error.message;}
    finally{busy=false;status();}
  });
  window.addEventListener('beforeunload',event=>{
    if(playground||dataKey(mainState)!==savedKey){event.preventDefault();event.returnValue='';}
  });
  document.querySelector('.eyebrow').textContent='Flujo de ventas · portal PHP';
  render();
    notifyUser('Control de versión activo. Los cambios de catálogo se guardan directamente; usa «Guardar versión» para crear una copia.');
})();
