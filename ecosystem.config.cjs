module.exports = {
  apps: [
    {
      name: 'Magalu-To-DB',
      cwd: __dirname,
      script: './build/index.js',
      interpreter: process.env.BUN_BIN || 'bun',
      exec_mode: 'fork',
      instances: 1,
      // Horas pares, todos os dias, no fuso do servidor.
      cron_restart: '0 */2 * * *',
      autorestart: false,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};