"use strict";

function changeShim(beforeData, afterData) {
  return {
    before: { data() { return beforeData; }},
    after: { data() { return afterData; }}
  };
}

function snapshotShim(data) {
  return { data() { return data; }};
}

function orderParamsFromPath(path) {
  const id = path.replace(/^orders\//u, "").split("/")[0] || "";
  return { params: { orderId: id } };
}

async function maybeRunOrderUpdate(handlersMod, prevData, mergedData, docPath, options = {}) {
  if (!docPath.startsWith("orders/")) return;
  await handlersMod.runOrderUpdateInventorySideEffects(
    changeShim(prevData || null, mergedData || {}),
    orderParamsFromPath(docPath)
  );

  /*
   * Shipment tracking email: fire-and-forget so a slow or failing SMTP server never
   * blocks or fails the admin save. The result is written to the order (`trackingEmail`).
   */
  if (prevData && typeof handlersMod.runOrderTrackingEmailSideEffects === "function") {
    Promise.resolve()
      .then(() => handlersMod.runOrderTrackingEmailSideEffects(
        changeShim(prevData, mergedData || {}),
        orderParamsFromPath(docPath),
        { req: options.req || null }
      ))
      .catch((err) => console.error("[orderHooks] tracking email", err));
  }
}

async function maybeRunOrderDelete(handlersMod, prevSnapshotData, docPath) {
  if (!docPath.startsWith("orders/")) return;
  await handlersMod.runOrderDeleteInventorySideEffects(
    snapshotShim(prevSnapshotData || {}),
    orderParamsFromPath(docPath)
  );
}

module.exports = {
  maybeRunOrderUpdate,
  maybeRunOrderDelete
};
