(() => {
  "use strict";
  const ns = window.__FKG_L10N__;
  const registry = new WeakMap();

  function idsFor(target, property, create = false) {
    let methods = registry.get(target);
    if (!methods && create) registry.set(target, methods = new Map());
    let ids = methods?.get(property);
    if (!ids && create) methods.set(property, ids = new Set());
    return ids;
  }

  ns.hasPatch = (target, id) => idsFor(target, null)?.has(id) ?? false;
  ns.markPatched = (target, id) => idsFor(target, null, true).add(id);
  ns.patchMethod = (target, property, id, wrap) => {
    const original = target?.[property];
    if (typeof original !== "function" || idsFor(target, property)?.has(id)) return false;
    const replacement = wrap(original);
    if (typeof replacement !== "function") throw new TypeError("Invalid hook " + id);
    target[property] = replacement;
    idsFor(target, property, true).add(id);
    return true;
  };
  ns.patchProto = (type, property, id, wrap) => ns.patchMethod(type?.prototype, property, id, wrap);
  ns.patchSetter = (target, property, id, wrap) => {
    const descriptor = target && Object.getOwnPropertyDescriptor(target, property);
    if (!descriptor?.configurable || typeof descriptor.set !== "function" ||
        idsFor(target, property)?.has(id)) return false;
    Object.defineProperty(target, property, { ...descriptor, set: wrap(descriptor.set) });
    idsFor(target, property, true).add(id);
    return true;
  };
})();
