import sys, json, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
J = json.load(open(sys.argv[1])); raw = np.load(sys.argv[2]); st = J['route_step_m']; e = np.array(J['ele']); x = np.arange(len(e)) * st / 1000
fig, ax = plt.subplots(2, 1, figsize=(18, 8), sharex=True)
ax[0].plot(x[:len(raw)], raw, '0.6', lw=0.7); ax[0].plot(x, e, 'b', lw=1.4)
for a, b in J['bridges']: ax[0].axvspan(a / 1000, b / 1000, color='orange', alpha=0.4)
for p in J['places']: ax[0].text(p['from_m'] / 1000, e.max(), p['name'], fontsize=8)
g = (e[20:] - e[:-20]) / (20 * st) * 100; ax[1].plot(x[10:-10], g); ax[1].axhline(0, color='k', lw=0.5); ax[1].grid()
ax[0].set_title(f"{J['name']} {J['stats']}"); fig.tight_layout(); fig.savefig(sys.argv[3], dpi=70)
