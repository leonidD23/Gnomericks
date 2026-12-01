// patchRegistry.js — реестр monkey-патчей с гарантированным откатом в disable().
//
// Проблема, которую он решает: расширение патчит методы и свойства прототипов
// GNOME Shell (folderProto.open, itemProto.getDragActor и т.д.). Раньше часть этих
// патчей никогда не восстанавливалась при disable(), из-за чего замыкания
// расширения оставались в памяти, а поведение Shell оставалось изменённым после
// выключения расширения.
//
// Использование:
//   const patches = new PatchRegistry();
//   patches.patch(proto, 'open', function (...) { ... });      // прототип: откат присваиванием оригинала
//   patches.own(actor, 'getDragActor', function (...) { ... }); // экземпляр: откат через delete (снимает тень с прототипа)
//   patches.define(ct, 'line_wrap', { get: () => true, set: () => {} }); // свойство: откат через delete
//   ...
//   patches.restore(); // в disable()
export class PatchRegistry {
    constructor() {
        this._entries = [];
    }

    // Патч метода на ПРОТОТИПЕ (или общем объекте). Откат — obj[name] = orig.
    // Возвращает false, если уже запатчен по паре obj+name.
    patch(obj, name, fn) {
        if (!obj || typeof obj[name] !== 'function')
            return false;
        if (this._entries.some(e => e.obj === obj && e.name === name))
            return false;
        this._entries.push({obj, name, orig: obj[name], kind: 'patch'});
        obj[name] = fn;
        return true;
    }

    // Патч метода на ЭКЗЕМПЛЯРЕ (тень над прототипом). Откат — delete obj[name].
    // Возвращает false, если уже запатчен по паре obj+name.
    own(obj, name, fn) {
        if (!obj)
            return false;
        if (this._entries.some(e => e.obj === obj && e.name === name))
            return false;
        this._entries.push({obj, name, orig: null, kind: 'own'});
        obj[name] = fn;
        return true;
    }

    // Переопределение JS-свойства через Object.defineProperty. Откат — delete obj[name].
    define(obj, name, descriptor) {
        if (!obj || Object.prototype.hasOwnProperty.call(obj, name))
            return false;
        try {
            Object.defineProperty(obj, name, descriptor);
        } catch (_e) {
            return false;
        }
        this._entries.push({obj, name, orig: null, kind: 'own'});
        return true;
    }

    restore() {
        // В обратном порядке: сначала снимаем тени экземпляров (delete), затем
        // возвращаем оригиналы прототипов. Так экземпляры «проявляют» уже
        // восстановленный прототип.
        for (let i = this._entries.length - 1; i >= 0; i--) {
            const {obj, name, orig, kind} = this._entries[i];
            try {
                if (kind === 'patch')
                    obj[name] = orig;
                else
                    delete obj[name];
            } catch (_e) {}
        }
        this._entries = [];
    }
}
