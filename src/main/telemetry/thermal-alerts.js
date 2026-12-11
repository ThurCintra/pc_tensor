const SENSORS = [
  { key: 'cpu', label: 'CPU', unit: '°C', limitKey: 'cpuTempC', read: (m) => m?.temperatures?.cpuMain },
  { key: 'gpu', label: 'GPU', unit: '°C', limitKey: 'gpuTempC', read: (m) => m?.temperatures?.gpu },
  { key: 'ram', label: 'Memória RAM', unit: '%', limitKey: 'ramPercent', read: (m) => m?.memory?.percentUsed },
];

/**
 * ThermalAlertMonitor
 * Dispara um alerta quando a temperatura de CPU ou GPU ou o uso da RAM cruzam o limite configurado.
 * Usa histerese (precisa cair `hysteresisC` unidades, °C ou pontos percentuais, abaixo do limite para rearmar)
 * e cooldown entre notificações para não inundar o usuário durante uma sessão longa.
 */
class ThermalAlertMonitor {
  constructor({ getSettings, notify = () => {}, now = () => Date.now(), hysteresisC = 5 } = {}) {
    this.getSettings = getSettings;
    this.notify = notify;
    this.now = now;
    this.hysteresisC = hysteresisC;
    this.state = new Map(SENSORS.map((s) => [s.key, { armed: true, lastFiredAt: -Infinity }]));
  }

  evaluate(metrics) {
    const alerts = this.getSettings().alerts;
    const thresholds = { cpuTempC: alerts.cpuTempC, gpuTempC: alerts.gpuTempC, ramPercent: alerts.ramPercent };
    const active = [];
    const fired = [];
    const now = this.now();
    const cooldownMs = alerts.cooldownMinutes * 60 * 1000;

    for (const sensor of SENSORS) {
      const temp = sensor.read(metrics);
      if (typeof temp !== 'number' || !Number.isFinite(temp)) continue;

      const limit = thresholds[sensor.limitKey];
      if (typeof limit !== 'number') continue;
      const st = this.state.get(sensor.key);

      if (temp >= limit) {
        // `temp` fica por compatibilidade; `value` e `unit` valem para todos os componentes
        const alert = { sensor: sensor.key, label: sensor.label, unit: sensor.unit, value: temp, temp, limit };
        active.push(alert);
        if (alerts.enabled && st.armed && now - st.lastFiredAt >= cooldownMs) {
          st.armed = false;
          st.lastFiredAt = now;
          fired.push(alert);
          try {
            this.notify(alert);
          } catch (err) {
            console.error('[ThermalAlertMonitor] Falha ao notificar:', err);
          }
        }
      } else if (temp <= limit - this.hysteresisC) {
        st.armed = true;
      }
    }

    return { enabled: alerts.enabled, thresholds, active, fired };
  }
}

module.exports = { ThermalAlertMonitor };
