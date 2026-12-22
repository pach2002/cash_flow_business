fetch('api/health.php', {cache: 'no-store'})
  .then(async response => {
    const status = await response.json();
    document.getElementById('status').textContent = response.ok && status.ok
      ? 'Conectado a MariaDB. Esquema de datos instalado.'
      : 'Pendiente: activa MySQL en XAMPP y ejecuta la instalación de la base.';
  })
  .catch(() => { document.getElementById('status').textContent = 'No fue posible consultar el servidor PHP.'; });
