import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Cairo from 'gi://cairo';

export class ShelfRenderer {
    constructor(backgroundActor, isDark = false) {
        this._bg = backgroundActor;
        this._isDark = isDark;
        this._area = new St.DrawingArea({
            x_expand: true,
            y_expand: true,
        });

        this._area.add_constraint(new Clutter.BindConstraint({
            source: this._bg,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));

        this._repaintId = this._area.connect('repaint', this._onRepaint.bind(this));
        this._bg.add_child(this._area);
    }

    setDarkMode(isDark) {
        if (this._isDark === isDark)
            return;
        this._isDark = isDark;
        this._area?.queue_repaint();
    }

    _drawRoundedTrapezoid(cr, xTopL, xTopR, yTop, xBotR, xBotL, yBot, r) {
        const dx = xBotR - xTopR;
        const dy = yBot - yTop;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const rTop = Math.min(r, (xTopR - xTopL) * 0.25, len * 0.35);
        const rBot = 1.2;

        cr.newPath();
        cr.moveTo(xTopL + rTop, yTop);
        cr.lineTo(xTopR - rTop, yTop);
        cr.curveTo(xTopR, yTop, xTopR, yTop, xTopR + ux * rTop, yTop + uy * rTop);
        cr.lineTo(xBotR - ux * rBot, yBot - uy * rBot);
        cr.curveTo(xBotR, yBot, xBotR, yBot, xBotR - rBot, yBot);
        cr.lineTo(xBotL + rBot, yBot);
        cr.curveTo(xBotL, yBot, xBotL, yBot, xBotL + ux * rBot, yBot - uy * rBot);
        cr.lineTo(xTopL - ux * rTop, yTop + uy * rTop);
        cr.curveTo(xTopL, yTop, xTopL, yTop, xTopL + rTop, yTop);
        cr.closePath();
    }

    _onRepaint(area) {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();

        if (w <= 0 || h <= 0) {
            cr.$dispose();
            return;
        }

        const topY = Math.round(h * 0.31);
        const foldY = h - 6;
        const botY = h - 2;
        const topInset = 34;
        const botInset = 2;
        const cornerR = 5.0;

        // 0. Мягкая внешняя тень под всей полкой
        const dropShadow = new Cairo.LinearGradient(0, botY - 1, 0, h);
        dropShadow.addColorStopRGBA(0.0, 0.0, 0.0, 0.0, 0.45);
        dropShadow.addColorStopRGBA(1.0, 0.0, 0.0, 0.0, 0.0);
        cr.newPath();
        cr.rectangle(botInset + 2, botY - 1, w - (botInset + 2) * 2, 3);
        cr.setSource(dropShadow);
        cr.fill();

        // 1. Стеклянная плоскость полки со светотенью глубины
        const planeGrad = new Cairo.LinearGradient(0, topY, 0, foldY);
        if (this._isDark) {
            planeGrad.addColorStopRGBA(0.0, 0.13, 0.15, 0.20, 0.76);
            planeGrad.addColorStopRGBA(0.45, 0.16, 0.18, 0.23, 0.82);
            planeGrad.addColorStopRGBA(1.0, 0.23, 0.26, 0.33, 0.88);
        } else {
            // Задний край чуть темнее (эффект глубины), передний — светлый глянцевый
            planeGrad.addColorStopRGBA(0.0, 0.68, 0.74, 0.82, 0.75);
            planeGrad.addColorStopRGBA(0.45, 0.79, 0.84, 0.90, 0.78);
            planeGrad.addColorStopRGBA(1.0, 0.91, 0.94, 0.98, 0.82);
        }

        this._drawRoundedTrapezoid(
            cr,
            topInset, w - topInset, topY,
            w - botInset, botInset, foldY,
            cornerR
        );

        cr.setSource(planeGrad);
        cr.fillPreserve();

        // Внутренняя затенённая кромка у дальнего края (как на эталоне)
        cr.setLineWidth(1.0);
        if (this._isDark)
            cr.setSourceRGBA(0.75, 0.82, 0.95, 0.10);
        else
            cr.setSourceRGBA(1.0, 1.0, 1.0, 0.12);
        cr.stroke();

        // 2. Световой блик на линии сгиба
        cr.newPath();
        cr.moveTo(botInset + 4, foldY);
        cr.lineTo(w - botInset - 4, foldY);
        cr.setLineWidth(1.2);
        if (this._isDark)
            cr.setSourceRGBA(0.85, 0.90, 1.0, 0.20);
        else
            cr.setSourceRGBA(1.0, 1.0, 1.0, 0.26);
        cr.stroke();

        // 3. Передний стеклянный торец
        const edgeGrad = new Cairo.LinearGradient(0, foldY, 0, botY);
        if (this._isDark) {
            edgeGrad.addColorStopRGBA(0.0, 0.26, 0.29, 0.36, 0.94);
            edgeGrad.addColorStopRGBA(1.0, 0.08, 0.09, 0.12, 0.96);
        } else {
            edgeGrad.addColorStopRGBA(0.0, 0.94, 0.96, 0.99, 0.90);
            edgeGrad.addColorStopRGBA(1.0, 0.70, 0.74, 0.80, 0.88);
        }

        const edgeR = 2.0;
        cr.newPath();
        cr.moveTo(botInset, foldY);
        cr.lineTo(w - botInset, foldY);
        cr.lineTo(w - botInset, botY - edgeR);
        cr.curveTo(w - botInset, botY, w - botInset, botY, w - botInset - edgeR, botY);
        cr.lineTo(botInset + edgeR, botY);
        cr.curveTo(botInset, botY, botInset, botY, botInset, botY - edgeR);
        cr.closePath();

        cr.setSource(edgeGrad);
        cr.fill();

        // 4. Нижняя тёмная каёмка торца
        cr.newPath();
        cr.moveTo(botInset + edgeR, botY);
        cr.lineTo(w - botInset - edgeR, botY);
        cr.setLineWidth(1.0);
        if (this._isDark)
            cr.setSourceRGBA(0.0, 0.0, 0.0, 0.90);
        else
            cr.setSourceRGBA(0.14, 0.18, 0.25, 0.72);
        cr.stroke();

        cr.$dispose();
    }

    destroy() {
        try {
            if (this._area) {
                if (this._repaintId)
                    this._area.disconnect(this._repaintId);
                this._area.destroy();
            }
        } catch (_e) {}
        this._area = null;
        this._bg = null;
    }
}

export class SeparatorRenderer {
    constructor(sepActor, isDark = false) {
        this._sep = sepActor;
        this._isDark = isDark;
        this._sep.set_style('min-width: 14px; width: 14px; margin-top: 0px; margin-bottom: 0px; padding: 0px; background-color: transparent;');
        this._area = new St.DrawingArea({
            x_expand: true,
            y_expand: true,
        });

        this._area.add_constraint(new Clutter.BindConstraint({
            source: this._sep,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));

        this._repaintId = this._area.connect('repaint', this._onRepaint.bind(this));
        this._sep.add_child(this._area);
    }

    setDarkMode(isDark) {
        if (this._isDark === isDark)
            return;
        this._isDark = isDark;
        this._area?.queue_repaint();
    }

    _onRepaint(area) {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();

        if (w <= 0 || h <= 0) {
            cr.$dispose();
            return;
        }

        const topY = Math.round(h * 0.38);
        const botY = h - 2;
        const centerX = w / 2;
        const slant = 6.2;

        // Объёмный гравированный разделитель: в тёмной теме — светлая линия с лёгкой тенью
        cr.newPath();
        cr.moveTo(centerX - slant + 1, topY);
        cr.lineTo(centerX + slant + 1, botY);
        cr.setLineWidth(1.0);
        if (this._isDark)
            cr.setSourceRGBA(0.0, 0.0, 0.0, 0.45);
        else
            cr.setSourceRGBA(1.0, 1.0, 1.0, 0.55);
        cr.stroke();

        cr.newPath();
        cr.moveTo(centerX - slant, topY);
        cr.lineTo(centerX + slant, botY);
        cr.setLineWidth(1.0);
        if (this._isDark)
            cr.setSourceRGBA(1.0, 1.0, 1.0, 0.34);
        else
            cr.setSourceRGBA(0.16, 0.21, 0.29, 0.48);
        cr.stroke();

        cr.$dispose();
    }

    destroy() {
        try {
            if (this._sep)
                this._sep.set_style(null);
            if (this._area) {
                if (this._repaintId)
                    this._area.disconnect(this._repaintId);
                this._area.destroy();
            }
        } catch (_e) {}
        this._area = null;
        this._sep = null;
    }
}
