import assert from "node:assert/strict";
import test from "node:test";
import {
  mapGeolocationError,
  startGeolocationWatch,
} from "../src/utils/geolocation.js";

test("Handles GPS permission denial cleanly without throwing or claiming location active", () => {
  const denied = mapGeolocationError({ code: 1 });
  assert.equal(denied.code, "PERMISSION_DENIED");
  assert.equal(denied.denied, true);
  assert.match(denied.message, /permission was denied/i);

  const unavailable = mapGeolocationError({ code: 2 });
  assert.equal(unavailable.code, "POSITION_UNAVAILABLE");
  assert.equal(unavailable.denied, false);

  const timeout = mapGeolocationError({ code: 3 });
  assert.equal(timeout.code, "TIMEOUT");
  assert.equal(timeout.denied, false);
});

test("startGeolocationWatch invokes error callback on GPS permission denial and clears watch cleanly", () => {
  let clearedId = null;
  const fakeNavigator = {
    geolocation: {
      watchPosition(_onSuccess, onErr) {
        onErr({ code: 1, message: "User denied Geolocation" });
        return 42;
      },
      clearWatch(id) {
        clearedId = id;
      },
    },
  };

  let receivedPos = null;
  let receivedErr = null;
  const stop = startGeolocationWatch(
    (pos) => {
      receivedPos = pos;
    },
    (err) => {
      receivedErr = err;
    },
    fakeNavigator
  );

  assert.equal(receivedPos, null);
  assert.equal(receivedErr?.code, "PERMISSION_DENIED");
  assert.equal(receivedErr?.denied, true);

  stop();
  assert.equal(clearedId, 42);
});

test("startGeolocationWatch emits structured fallback error when browser lacks geolocation", () => {
  let receivedErr = null;
  const stop = startGeolocationWatch(
    () => {},
    (err) => {
      receivedErr = err;
    },
    {}
  );

  assert.equal(receivedErr?.code, "GEOLOCATION_UNSUPPORTED");
  assert.equal(receivedErr?.denied, false);
  stop();
});
