// The screens are read finished: a number counting up or a box rising in would be read mid-way.
require("../../src/look/Motion").setMotionAllowed(false);
// The phone's own bars are measured by Android; a test gives the screen a plain one.
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
// The robot check's and Add card's web pages run only on a phone. A test's box is a plain view, and
// each box drawn is kept (`boxes`, newest last, `gone` once closed), so a test can say back what
// Cloudflare's or Square's page would; what the app asks the page to run is kept in `injected`.
jest.mock("react-native-webview", () => {
  const { createElement, useEffect, useImperativeHandle, useRef } = require("react");
  const { View } = require("react-native");
  const boxes = [];
  function WebView(props) {
    const self = useRef(null);
    if (self.current === null) {
      self.current = { props, gone: false, injected: [] };
      boxes.push(self.current);
    }
    self.current.props = props;
    useImperativeHandle(props.ref, () => ({
      injectJavaScript: (script) => {
        self.current.injected.push(script);
      },
    }));
    useEffect(() => () => {
      self.current.gone = true;
    }, []);
    return createElement(View, { testID: props.testID });
  }
  return { WebView, boxes };
});
// RevenueCat's package runs only on a phone; a screen test hands the app its own store (21e-ii). Its codes are its own.
jest.mock("react-native-purchases", () => ({
  __esModule: true,
  default: {},
  PURCHASES_ERROR_CODE: {
    PURCHASE_CANCELLED_ERROR: "1",
    STORE_PROBLEM_ERROR: "2",
    PURCHASE_NOT_ALLOWED_ERROR: "3",
    PRODUCT_ALREADY_PURCHASED_ERROR: "6",
    RECEIPT_ALREADY_IN_USE_ERROR: "7",
    NETWORK_ERROR: "10",
    PAYMENT_PENDING_ERROR: "20",
    OFFLINE_CONNECTION_ERROR: "35",
  },
}));
// Google's package runs only on a phone; a screen test hands the app its own Google instead.
jest.mock("react-native-nitro-google-signin", () => ({ GoogleOneTapSignIn: {} }));
// Apple's package (41k-i): its box is a test's own (`apple`); its button a plain press, under Apple's own words; it is
// offered only where a test says so (`appleHere`).
jest.mock("expo-apple-authentication", () => {
  const { Pressable, Text } = require("react-native");
  const React = require("react");
  return {
    isAvailableAsync: jest.fn(() => Promise.resolve(false)),
    signInAsync: jest.fn(() => Promise.reject(Object.assign(new Error("no Apple box in a test"), { code: "ERR_REQUEST_FAILED" }))),
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
    AppleAuthenticationButtonType: { SIGN_IN: 0, CONTINUE: 1, SIGN_UP: 2 },
    AppleAuthenticationButtonStyle: { WHITE: 0, WHITE_OUTLINE: 1, BLACK: 2 },
    AppleAuthenticationButton: ({ onPress, testID, buttonType }) =>
      React.createElement(
        Pressable,
        { onPress, testID, accessibilityRole: "button", accessibilityLabel: buttonType === 1 ? "Continue with Apple" : "Sign in with Apple" },
        React.createElement(Text, null, buttonType === 1 ? "Continue with Apple" : "Sign in with Apple"),
      ),
  };
});
// The screen's brightness and keeping it awake are the phone's own; a test reads what was asked.
jest.mock("expo-brightness", () => ({
  getBrightnessAsync: jest.fn(() => Promise.resolve(0.4)),
  setBrightnessAsync: jest.fn(() => Promise.resolve()),
  restoreSystemBrightnessAsync: jest.fn(() => Promise.resolve()),
}));
// A workout's id from the phone's proper random source (64a-ii); Node's own here.
jest.mock("expo-crypto", () => ({
  randomUUID: () => require("node:crypto").randomUUID(),
  getRandomBytesAsync: (count) => Promise.resolve(Uint8Array.from(require("node:crypto").randomBytes(count))),
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  // As the phone's own: the digest of the bytes given, as an ArrayBuffer of its own (62a).
  digest: (_algorithm, data) => Promise.resolve(Uint8Array.from(require("node:crypto").createHash("sha256").update(Buffer.from(data)).digest()).buffer),
}));
jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
  deactivateKeepAwake: jest.fn(() => Promise.resolve()),
}));
// The phone's own files: a screen test that logs a meal hands the app its own store
// (`mealStore`); every other test gets this one, in memory, which forgets nothing between tests.
jest.mock("expo-file-system", () => {
  const files = new Map();
  // A file's size is its text's bytes unless a test gives it one (`File.sizes`, 53m-ii: a folder past 40 MB without 40 MB of
  // text), and its time the moment it was last written unless a test gives it one (`File.times`).
  const sizes = new Map();
  const times = new Map();
  const wrote = (uri) => {
    times.set(uri, Date.now());
    sizes.delete(uri);
  };
  const sizeOf = (uri) => sizes.get(uri) ?? Buffer.byteLength(String(files.get(uri) ?? ""));
  class File {
    constructor(dir, name) {
      this.uri = name === undefined ? dir : `${dir.uri}/${name}`;
    }
    get exists() {
      return files.has(this.uri);
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf("/") + 1);
    }
    text() {
      return Promise.resolve(files.get(this.uri) ?? "");
    }
    textSync() {
      if (!files.has(this.uri)) throw new Error("no such file");
      return String(files.get(this.uri));
    }
    create() {
      files.set(this.uri, "");
      wrote(this.uri);
    }
    delete() {
      files.delete(this.uri);
      sizes.delete(this.uri);
      times.delete(this.uri);
    }
    write(text) {
      files.set(this.uri, text);
      wrote(this.uri);
    }
    get size() {
      return files.has(this.uri) ? sizeOf(this.uri) : 0;
    }
    get modificationTime() {
      return files.has(this.uri) ? (times.get(this.uri) ?? null) : null;
    }
    info() {
      return files.has(this.uri) ? { exists: true, uri: this.uri, size: sizeOf(this.uri), modificationTime: times.get(this.uri) ?? null } : { exists: false };
    }
    base64() {
      return files.has(this.uri) ? Promise.resolve(files.get(this.uri)) : Promise.reject(new Error("no such file"));
    }
    /** The file's text as its bytes (an exercise's picture, 62a, is checked by its sha256). */
    arrayBuffer() {
      return files.has(this.uri) ? Promise.resolve(Uint8Array.from(Buffer.from(String(files.get(this.uri)))).buffer) : Promise.reject(new Error("no such file"));
    }
    move(to) {
      files.set(to.uri, files.get(this.uri));
      if (sizes.has(this.uri)) sizes.set(to.uri, sizes.get(this.uri));
      else sizes.delete(to.uri);
      times.set(to.uri, times.get(this.uri) ?? Date.now());
      files.delete(this.uri);
      sizes.delete(this.uri);
      times.delete(this.uri);
      this.uri = to.uri;
      return Promise.resolve();
    }
  }
  File.sizes = sizes;
  File.times = times;
  // A download is a test's to answer (`File.downloadFileAsync.mockImplementation`); by default it lands.
  // As on the phone: a folder that is gone refuses the file, and a download stopped before it lands writes nothing.
  const folders = new Set();
  File.downloadFileAsync = jest.fn((_url, to, options) => {
    if (options?.signal?.aborted) return Promise.reject(new Error("The operation was aborted."));
    if (!folders.has(to.uri.slice(0, to.uri.lastIndexOf("/")))) return Promise.reject(new Error("no such folder"));
    files.set(to.uri, "photo");
    wrote(to.uri);
    return Promise.resolve(to);
  });
  class Directory {
    constructor(dir, name) {
      const at = typeof dir === "string" ? dir : dir.uri;
      this.uri = name === undefined ? at : `${at}/${name}`;
    }
    get exists() {
      return folders.has(this.uri);
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf("/") + 1);
    }
    /** Every file's bytes inside it, as the phone counts them; null for a folder that is not there. */
    get size() {
      if (!folders.has(this.uri)) return null;
      let bytes = 0;
      for (const uri of files.keys()) if (uri.startsWith(`${this.uri}/`)) bytes += sizeOf(uri);
      return bytes;
    }
    /** What is right inside it, files and folders, as the phone lists them. */
    list() {
      const inside = (uri) => uri.startsWith(`${this.uri}/`) && !uri.slice(this.uri.length + 1).includes("/");
      return [...[...folders].filter(inside).map((uri) => new Directory({ uri })), ...[...files.keys()].filter(inside).map((uri) => new File(uri))];
    }
    /** As on the phone: the folders above it are made too only where that is asked for (`intermediates`). */
    create(options) {
      if (options?.intermediates) for (let at = this.uri.indexOf("/"); at > 0; at = this.uri.indexOf("/", at + 1)) folders.add(this.uri.slice(0, at));
      folders.add(this.uri);
    }
    /** With everything in it, folders and files. */
    delete() {
      folders.delete(this.uri);
      for (const uri of [...folders]) if (uri.startsWith(`${this.uri}/`)) folders.delete(uri);
      for (const uri of [...files.keys()]) if (uri.startsWith(`${this.uri}/`)) files.delete(uri);
    }
  }
  return { File, Directory, Paths: { document: new Directory({ uri: "documents" }), cache: new Directory({ uri: "cache" }) } };
});
// Expo's older file calls, by name (53m-ii reads the downloads' folder through them): the same files as the newer ones above.
// A folder's size is every file's inside it, as the phone counts it; a time is in seconds, as these calls give it.
jest.mock("expo-file-system/legacy", () => {
  const { File, Directory } = jest.requireMock("expo-file-system");
  return {
    readDirectoryAsync: jest.fn(async (uri) => {
      const here = new Directory(uri);
      if (!here.exists) throw new Error(`no such folder: ${uri}`);
      return here.list().map((one) => one.name);
    }),
    getInfoAsync: jest.fn(async (uri) => {
      const here = new Directory(uri);
      if (here.exists) return { exists: true, isDirectory: true, uri, size: here.size, modificationTime: 0 };
      const info = new File(uri).info();
      if (!info.exists) return { exists: false, isDirectory: false, uri };
      return { exists: true, isDirectory: false, uri, size: info.size, modificationTime: (info.modificationTime ?? 0) / 1000 };
    }),
    deleteAsync: jest.fn(async (uri, options) => {
      const one = new File(uri);
      if (one.exists) one.delete();
      else if (options?.idempotent !== true) throw new Error(`no such file: ${uri}`);
    }),
  };
});
// The phone's own Share box (19b): it takes a file's address; a test reads what it was given
// (`shareAsync.mock.calls`) or says it fails (`mockRejectedValueOnce`, `isAvailableAsync.mockResolvedValueOnce(false)`).
jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(() => Promise.resolve(true)),
  shareAsync: jest.fn(() => Promise.resolve()),
}));
// The camera, the gallery and the drawing of a photo are the phone's own (33b-i). A test says what
// each gives back (`camera`, `picker.next`, `drawing.base64`) and reads what was asked of it.
jest.mock("expo-camera", () => {
  const { createElement, forwardRef, useCallback, useEffect, useImperativeHandle, useState } = require("react");
  const { View } = require("react-native");
  const granted = { granted: true, canAskAgain: true, status: "granted", expires: "never" };
  const camera = { permission: granted, afterAsk: granted, asked: 0, pictures: 0, fails: false, late: false, held: null, box: null };
  const CameraView = forwardRef(function CameraView(props, ref) {
    useImperativeHandle(ref, () => ({
      takePictureAsync: () => {
        camera.pictures += 1;
        // A photo the phone takes its time over (`held`, once): the test says when it comes (39e).
        const { held } = camera;
        camera.held = null;
        if (held !== null) return held;
        return camera.fails ? Promise.reject(new Error("camera")) : Promise.resolve({ uri: "file:///camera/photo.jpg", width: 4000, height: 3000 });
      },
    }));
    // Once a view, as an iPhone does.
    const { onCameraReady } = props;
    useEffect(() => {
      onCameraReady?.();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return createElement(View, {
      testID: "camera-view",
      facing: props.facing,
      enableTorch: props.enableTorch,
      barcodeScannerSettings: props.barcodeScannerSettings,
      onBarcodeScanned: props.onBarcodeScanned,
      responsiveOrientationWhenOrientationLocked: props.responsiveOrientationWhenOrientationLocked,
    });
  });
  // As Expo's hook: read once when first shown; asked, the phone's answer becomes its setting; read again, the setting as it
  // is now (a test changes `camera.permission` for one changed in the phone's settings), never asked. `late`: nothing is known
  // (null) until a moment after it is first shown, as on a phone.
  function useCameraPermissions() {
    const [now, setNow] = useState(camera.late ? null : camera.permission);
    useEffect(() => {
      if (!camera.late) return undefined;
      const timer = setTimeout(() => setNow(camera.permission), 20);
      return () => clearTimeout(timer);
    }, []);
    const ask = useCallback(() => {
      camera.asked += 1;
      const answer = () => {
        camera.permission = camera.afterAsk;
        setNow(camera.afterAsk);
        return camera.afterAsk;
      };
      // The phone's box stays up until the test lets it go (`box`).
      return camera.box === null ? Promise.resolve(answer()) : camera.box.then(answer);
    }, []);
    const read = useCallback(() => {
      setNow(camera.permission);
      return Promise.resolve(camera.permission);
    }, []);
    return [now, ask, read];
  }
  return { CameraView, useCameraPermissions, camera };
});
jest.mock("expo-image-picker", () => {
  // The phone's camera app (a share card's photo, 39a): `taken` what it gives back, `allowed` the camera's permission.
  const picker = { next: { canceled: true, assets: null }, opened: 0, taken: { canceled: true, assets: null }, cameraOpened: 0, allowed: true };
  return {
    picker,
    launchImageLibraryAsync: jest.fn(() => {
      picker.opened += 1;
      return Promise.resolve(picker.next);
    }),
    requestCameraPermissionsAsync: jest.fn(() => Promise.resolve({ granted: picker.allowed })),
    launchCameraAsync: jest.fn(() => {
      picker.cameraOpened += 1;
      return Promise.resolve(picker.taken);
    }),
  };
});
// A share card made into a picture (39a): each picture made is kept (`shots.made`: the view drawn and how), or it fails.
jest.mock("react-native-view-shot", () => {
  const shots = { made: [], fails: false };
  return {
    shots,
    captureRef: jest.fn((view, options) => {
      if (shots.fails) return Promise.reject(new Error("could not draw"));
      shots.made.push({ view: view?.current ?? null, options });
      return Promise.resolve(`file:///cache/ReactNative-snapshot-${String(shots.made.length)}.${options.format === "png" ? "png" : "jpg"}`);
    }),
  };
});
// The phone's Photos (39a): each picture put there is kept (`photos.saved`); `granted` the answer to Android 10's question.
jest.mock("expo-media-library", () => {
  const photos = { saved: [], granted: true, asked: 0 };
  return {
    photos,
    requestPermissionsAsync: jest.fn(() => {
      photos.asked += 1;
      return Promise.resolve({ granted: photos.granted });
    }),
    Asset: {
      create: jest.fn((uri) => {
        photos.saved.push(uri);
        return Promise.resolve({ id: `content://media/external/images/media/${String(photos.saved.length)}` });
      }),
    },
  };
});
jest.mock("expo-image-manipulator", () => {
  // `base64`: what the drawing gives back (`queue`, where set, first); `sizes`: each size it was asked to draw; `saves`: how it was asked to save;
  // `held`: a drawing the phone takes its time over, until the test lets it go.
  const drawing = { base64: "", queue: [], sizes: [], crops: [], saves: [], fails: false, held: null };
  const image = (size) => ({
    width: size.width,
    height: size.height,
    saveAsync: (options) => {
      drawing.saves.push({ format: options?.format, compress: options?.compress });
      if (drawing.fails) return Promise.reject(new Error("drawing"));
      const base64 = drawing.queue.shift() ?? drawing.base64;
      const drawn = { uri: "file:///cache/small.jpg", ...size, ...(options?.base64 ? { base64 } : {}) };
      return drawing.held === null ? Promise.resolve(drawn) : drawing.held.then(() => drawn);
    },
  });
  const manipulate = (source) => {
    let size = typeof source === "string" ? { width: 3000, height: 4000 } : { width: source.width, height: source.height };
    const context = {
      // The part of it kept (a person's own photo, 44d): `drawing.crops`.
      crop: (to) => {
        size = { width: to.width, height: to.height };
        drawing.crops.push(to);
        return context;
      },
      resize: (to) => {
        size = { width: to.width ?? size.width, height: to.height ?? size.height };
        drawing.sizes.push(size);
        return context;
      },
      renderAsync: () => Promise.resolve(image(size)),
    };
    return context;
  };
  return { drawing, ImageManipulator: { manipulate }, SaveFormat: { JPEG: "jpeg", PNG: "png", WEBP: "webp" } };
});
// The phone's notifications (18b-i). A test says what Android answers (`notifications.permission`,
// `afterAsk`, `token`) and reads what was asked of it. Off by default, so no screen test meets the
// question it did not ask for.
jest.mock("expo-notifications", () => {
  const off = { granted: false, canAskAgain: false, status: "denied" };
  const notifications = {
    permission: off,
    afterAsk: off,
    asked: 0,
    token: "phone-address-1",
    // "ios" on an iPhone's tests: Apple's address, as Expo's package hands it there (41j-ii).
    tokenType: "android",
    presented: [],
    dismissed: [],
    dismissedAll: 0,
    unregistered: 0,
    taps: [],
    received: [],
    scheduled: [],
    tokenListeners: [],
    last: null,
    handler: null,
    channels: [],
    channelsOff: [],
    registeredTasks: [],
  };
  // Listeners stay: the app listens for taps from the moment it starts, once.
  const reset = () => {
    Object.assign(notifications, { permission: off, afterAsk: off, asked: 0, token: "phone-address-1", tokenType: "android", presented: [], dismissed: [], dismissedAll: 0, unregistered: 0, last: null, handler: null, channels: [], channelsOff: [], scheduled: [] });
  };
  return {
    notifications,
    reset,
    AndroidImportance: { NONE: 2, DEFAULT: 5 },
    getNotificationChannelAsync: (id) => Promise.resolve({ id, importance: notifications.channelsOff.includes(id) ? 2 : 5 }),
    setNotificationHandler: (handler) => {
      notifications.handler = handler;
    },
    setNotificationChannelAsync: (id, channel) => {
      notifications.channels.push({ id, ...channel });
      return Promise.resolve(null);
    },
    getPermissionsAsync: () => Promise.resolve(notifications.permission),
    requestPermissionsAsync: () => {
      notifications.asked += 1;
      notifications.permission = notifications.afterAsk;
      return Promise.resolve(notifications.afterAsk);
    },
    getDevicePushTokenAsync: () => Promise.resolve({ type: notifications.tokenType, data: notifications.token }),
    addPushTokenListener: (listener) => {
      notifications.tokenListeners.push(listener);
      return { remove: () => { notifications.tokenListeners = notifications.tokenListeners.filter((one) => one !== listener); } };
    },
    addNotificationResponseReceivedListener: (listener) => {
      notifications.taps.push(listener);
      return { remove: () => { notifications.taps = notifications.taps.filter((one) => one !== listener); } };
    },
    addNotificationReceivedListener: (listener) => {
      notifications.received.push(listener);
      return { remove: () => { notifications.received = notifications.received.filter((one) => one !== listener); } };
    },
    scheduleNotificationAsync: (request) => {
      notifications.scheduled.push(request);
      return Promise.resolve(request.identifier ?? "scheduled");
    },
    getLastNotificationResponse: () => notifications.last,
    clearLastNotificationResponse: () => {
      notifications.last = null;
    },
    getPresentedNotificationsAsync: () => Promise.resolve(notifications.presented),
    dismissNotificationAsync: (id) => {
      notifications.dismissed.push(id);
      return Promise.resolve();
    },
    dismissAllNotificationsAsync: () => {
      notifications.dismissedAll += 1;
      return Promise.resolve();
    },
    registerTaskAsync: (name) => {
      notifications.registeredTasks.push(name);
      return Promise.resolve(null);
    },
    unregisterForNotificationsAsync: () => {
      notifications.unregistered += 1;
      return Promise.resolve();
    },
  };
});
// The task Android runs to draw a notification: its body is called by the tests themselves (drawPush).
jest.mock("expo-task-manager", () => {
  const tasks = new Map();
  return { tasks, defineTask: (name, task) => { tasks.set(name, task); } };
});
// The phone's own key store, for what is not the sign-in (the notifications' "Not now").
jest.mock("expo-secure-store", () => {
  const kept = new Map();
  return {
    kept,
    getItemAsync: (key) => Promise.resolve(kept.has(key) ? kept.get(key) : null),
    setItemAsync: (key, value) => {
      kept.set(key, value);
      return Promise.resolve();
    },
    deleteItemAsync: (key) => {
      kept.delete(key);
      return Promise.resolve();
    },
  };
});
// The phone's location (ROADMAP Stage 5 37a): a test sets what Android answers (`location.state`) and
// reads what was asked of it; the points themselves are handed in by the test, as Android hands them
// to the run's task.
jest.mock("expo-location", () => {
  // `iosAccuracy`: an iPhone's Precise Location, "full" or "reduced" (41d), read only where the test is an iPhone.
  const state = { services: true, granted: true, canAskAgain: true, accuracy: "fine", iosAccuracy: "full", asked: 0, started: [], running: false, watching: 0, watcher: null, acceptsTurnOn: true, whileStopping: null, refusesStart: false, lastKnown: null, lastKnownAsked: [] };
  const answer = () => ({
    granted: state.granted,
    canAskAgain: state.canAskAgain,
    status: state.granted ? "granted" : "denied",
    android: { accuracy: state.granted ? state.accuracy : "none" },
    ios: { scope: state.granted ? "whenInUse" : "none", accuracy: state.iosAccuracy },
  });
  return {
    state,
    Accuracy: { BestForNavigation: 6 },
    ActivityType: { Fitness: 3 },
    hasServicesEnabledAsync: () => Promise.resolve(state.services),
    // Google's Turn on box: a test sets whether the person accepts it.
    enableNetworkProviderAsync: () => {
      if (!state.acceptsTurnOn) return Promise.reject(new Error("declined"));
      state.services = true;
      return Promise.resolve();
    },
    getForegroundPermissionsAsync: () => Promise.resolve(answer()),
    requestForegroundPermissionsAsync: () => {
      state.asked += 1;
      return Promise.resolve(answer());
    },
    // `refusesStart`: Android refusing the run's location service once (the phone locked during 3, 2, 1).
    startLocationUpdatesAsync: (task, options) => {
      if (state.refusesStart) {
        state.refusesStart = false;
        return Promise.reject(new Error("Foreground service cannot be started"));
      }
      state.started.push({ task, options });
      state.running = true;
      return Promise.resolve();
    },
    hasStartedLocationUpdatesAsync: () => Promise.resolve(state.running),
    // `whileStopping`: what Android hands over while its location stops, as it can (a test sets it, once).
    stopLocationUpdatesAsync: () => {
      const meanwhile = state.whileStopping;
      state.whileStopping = null;
      const stop = () => {
        state.running = false;
      };
      if (typeof meanwhile === "function") return meanwhile().then(stop);
      stop();
      return Promise.resolve();
    },
    // Where Android last knew the phone was (`lastKnown`, a test's), and what each ask allowed.
    getLastKnownPositionAsync: (options) => {
      state.lastKnownAsked.push(options);
      return Promise.resolve(state.lastKnown);
    },
    // `watcher`: the newest watch's own callback, so a test hands the page before Start a point (37u, A7).
    watchPositionAsync: (_options, callback) => {
      state.watching += 1;
      state.watcher = callback;
      return Promise.resolve({ remove: () => { state.watching -= 1; if (state.watcher === callback) state.watcher = null; } });
    },
  };
});
// The run's voice (ROADMAP Stage 5 37a-ii), this app's own Android code: a test reads what was said,
// whether it was told to stop, sets what the phone answers ("ok", "off", "noEnglish"), and
// `missing` stands for a phone with no such code (an iPhone, until item 21).
jest.mock("../../src/screens/running/runVoiceNative", () => {
  const actual = jest.requireActual("../../src/screens/running/runVoiceNative");
  // `ahead`: the lines last handed over to be said later (37d-ii), each with its ms from then.
  // `handed`: the lines of the last sayAt itself, which quiet does not clear.
  // `hushed`: how many lines had been said at each hush (37n), so a test reads that it came before the pause's words.
  const voice = { said: [], quieted: 0, canSpeak: "ok", missing: false, ahead: [], warmed: 0, handed: [], hushed: [] };
  const native = {
    say: (text) => {
      voice.said.push(text);
      return Promise.resolve();
    },
    quiet: () => {
      voice.quieted += 1;
      voice.ahead = [];
      return Promise.resolve();
    },
    sayAt: (texts, inMs) => {
      voice.ahead = texts.map((text, i) => ({ text, inMs: inMs[i] }));
      voice.handed = texts;
      return Promise.resolve();
    },
    warm: () => {
      voice.warmed += 1;
      return Promise.resolve();
    },
    hush: () => {
      voice.hushed.push(voice.said.length);
      return Promise.resolve();
    },
    check: () => Promise.resolve(voice.canSpeak),
  };
  return {
    voice,
    speakState: actual.speakState,
    get runVoiceNative() {
      return voice.missing ? null : native;
    },
  };
});
// The phone's motion sensor during a run (37i), modules/run-motion's Android code. `motion.send(at, sd, n)` hands one
// finished second over as the Android code would, whether it is reading or not: the app's own code must leave out
// what is not the run's. `starts` and `stops` count the calls, `reading` says whether it reads now, `missing`
// stands for a phone with no such code (an iPhone, a copy built before it), `fails` for a sensor that throws.
// The compass for the map's beam (37p): `motion.turn(deg, sure)` sends what the Android code would read from a phone
// lying flat with its top at `deg` (Android's rotation matrix, its error estimate for `sure`: 10°, 30°, 45° or 90°);
// `motion.read(raw)` sends anything at all; `compass` counts its starts and stops and keeps the places it was told;
// `compass.none` is a phone with no compass, `compass.old` a copy built before 37p (no compass functions at all).
// The phone's own step counter for an indoor run (37q-ii-a): `motion.stepTo(at, total)` hands one reading over as the
// Android code would (the counter's total since the phone was switched on); `steps.answer` is what starting it says ("ok",
// "denied", "none"), `steps.can` whether the phone has one, `steps.old` a copy built before 37q-ii-a (no step functions).
// An iPhone's Motion & Fitness question (41c): `steps.ask` is what it answers ("ok", "settings", "none", or "fails" for a
// question that throws), `steps.asked` counts the questions.
jest.mock("../../src/screens/running/runMotionNative", () => {
  const freshCompass = () => ({ none: false, old: false, reading: false, starts: 0, stops: 0, places: [], listeners: [] });
  // `iphone`: the counter is an iPhone's (41d), which says whether its readings are up to now (`settled`).
  const freshSteps = () => ({ can: true, old: false, answer: "ok", ask: "ok", asked: 0, reading: false, starts: 0, stops: 0, waiting: [], iphone: false, settled: true });
  const fresh = () => ({ missing: false, fails: false, reading: false, starts: 0, stops: 0, waiting: [], compass: freshCompass(), steps: freshSteps() });
  const motion = { ...fresh() };
  motion.send = (at, sd, n = 25) => {
    motion.waiting.push({ at, sd, n });
  };
  motion.read = (raw) => {
    for (const listener of [...motion.compass.listeners]) listener(raw);
  };
  motion.turn = (deg, sure = 3) => {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const error = [90, 45, 30, 10][sure] ?? 90;
    motion.read({ r: [c, s, 0, -s, c, 0, 0, 0, 1], rotation: 0, declination: 0, accuracy: (error * Math.PI) / 180, status: 3 });
  };
  motion.stepTo = (at, total) => {
    motion.steps.waiting.push({ at, steps: total });
  };
  motion.reset = () => Object.assign(motion, fresh());
  const stepsNative = {
    stepsCan: () => motion.steps.can,
    stepsAsk: () => {
      motion.steps.asked += 1;
      // "fails": the question itself throws (round one: Start then reads the real state through stepsStart).
      return motion.steps.ask === "fails" ? Promise.reject(new Error("pedometer")) : Promise.resolve(motion.steps.ask);
    },
    stepsStart: () => {
      motion.steps.starts += 1;
      if (motion.steps.answer === "ok") motion.steps.reading = true;
      return motion.steps.answer;
    },
    stepsStop: () => {
      motion.steps.stops += 1;
      motion.steps.reading = false;
      motion.steps.waiting = [];
    },
    stepsTake: () => {
      // Android hands nothing over from a counter that is not read.
      const out = motion.steps.reading ? motion.steps.waiting : [];
      motion.steps.waiting = [];
      return out;
    },
  };
  const compassNative = {
    compassStart: () => {
      motion.compass.starts += 1;
      if (motion.compass.none) return false;
      motion.compass.reading = true;
      return true;
    },
    compassStop: () => {
      motion.compass.stops += 1;
      motion.compass.reading = false;
    },
    compassPlace: (lat, lng) => {
      motion.compass.places.push([lat, lng]);
    },
    addListener: (event, listener) => {
      if (event !== "heading") throw new Error(`no event ${event}`);
      motion.compass.listeners.push(listener);
      return {
        remove: () => {
          motion.compass.listeners = motion.compass.listeners.filter((l) => l !== listener);
        },
      };
    },
  };
  const native = {
    start: () => {
      if (motion.fails) throw new Error("sensor");
      motion.starts += 1;
      motion.reading = true;
      return true;
    },
    stop: () => {
      if (motion.fails) throw new Error("sensor");
      motion.stops += 1;
      motion.reading = false;
      motion.waiting = [];
    },
    take: () => {
      if (motion.fails) throw new Error("sensor");
      const out = motion.waiting;
      motion.waiting = [];
      return out;
    },
  };
  return {
    motion,
    get runMotionNative() {
      if (motion.missing) return null;
      const iphoneSteps = motion.steps.iphone ? { stepsSettled: () => motion.steps.settled } : {};
      const withSteps = motion.steps.old ? native : { ...native, ...stepsNative, ...iphoneSteps };
      return motion.compass.old ? withSteps : { ...withSteps, ...compassNative };
    },
  };
});
// The phone's battery limit on this app (37l), modules/run-battery's Android code. `restricted` is what Android
// answers, `opens` counts the presses that opened its battery page, `opened` is whether that page opened,
// `missing` stands for a phone with no such code (an iPhone, a copy built before it), `fails` for one that throws.
jest.mock("../../src/screens/running/runBatteryNative", () => {
  const fresh = () => ({ restricted: false, opened: true, missing: false, fails: false, opens: 0 });
  const battery = { ...fresh() };
  battery.reset = () => Object.assign(battery, fresh());
  const native = {
    restricted: () => {
      if (battery.fails) throw new Error("battery");
      return battery.restricted;
    },
    open: () => {
      if (battery.fails) throw new Error("battery");
      battery.opens += 1;
      return battery.opened;
    },
  };
  return {
    battery,
    get runBatteryNative() {
      return battery.missing ? null : native;
    },
  };
});
// A share card straight into an Instagram story (39d), modules/instagram-story's Android code. `there` is whether Instagram
// is on the phone, `asked` counts the times the app asked, `opened` keeps each story handed to it (its pictures and colours as
// given), `opens` is what Instagram's opening answers, `missing` stands for a phone with no such code (an iPhone, a copy
// built before it), `fails` for one that throws.
jest.mock("../../src/screens/share/instagramNative", () => {
  const fresh = () => ({ there: true, asked: 0, opened: [], opens: true, missing: false, fails: false });
  const instagram = { ...fresh() };
  instagram.reset = () => Object.assign(instagram, fresh());
  const native = {
    available: () => {
      instagram.asked += 1;
      if (instagram.fails) throw new Error("instagram");
      return instagram.there;
    },
    open: (pictures) => {
      if (instagram.fails) return Promise.reject(new Error("instagram"));
      instagram.opened.push(pictures);
      return Promise.resolve(instagram.opens);
    },
  };
  return {
    instagram,
    get instagramStoryNative() {
      return instagram.missing ? null : native;
    },
  };
});
// The indoor run's service (37q-ii-b), modules/run-service's Android code. `on` is whether Android is running it with its
// notification now, `tries` counts every call that asks for it (a call that throws included), `starts` and `stops` count
// the calls that got through, `shown` keeps each notification's words and colour, `beat()`
// hands the app one beat as the Android code does once a second (whether or not the service is on, as the code's beat
// thread does), `refuses` stands for Android refusing a start (the app not in front), `missing` for a phone with no such
// code (an iPhone, a copy built before it), `fails` for one that throws.
jest.mock("../../src/screens/running/runServiceNative", () => {
  const fresh = () => ({ on: false, tries: 0, starts: 0, stops: 0, shown: [], listeners: [], refuses: false, missing: false, fails: false });
  const service = { ...fresh() };
  service.reset = () => Object.assign(service, fresh());
  service.beat = () => {
    for (const listener of [...service.listeners]) listener();
  };
  const native = {
    start: (title, body, colour) => {
      service.tries += 1;
      if (service.fails) throw new Error("service");
      service.starts += 1;
      if (service.refuses) return false;
      service.on = true;
      service.shown.push({ title, body, colour });
      return true;
    },
    stop: () => {
      if (service.fails) throw new Error("service");
      service.stops += 1;
      service.on = false;
    },
    addListener: (event, listener) => {
      service.tries += 1;
      if (service.fails) throw new Error("service");
      if (event !== "beat") throw new Error(`no event ${event}`);
      service.listeners.push(listener);
      return {
        remove: () => {
          service.listeners = service.listeners.filter((l) => l !== listener);
        },
      };
    },
  };
  return {
    service,
    get runServiceNative() {
      return service.missing ? null : native;
    },
  };
});
// The app's clip player (62b), expo-video's: drawn as a box carrying the clip it was given and whether it plays
// (`clip-player`, its `uri` and `playing`). Its first frame is drawn at once, or, with `clipPlayer.firstFrame = "held"`,
// only when a test calls `clipPlayer.release(uri)`, as a real clip that is still loading. A test stands for a copy of the
// app built before it with `clipPlayer.missing = true`.
jest.mock("../../src/library/clipNative", () => {
  const React = require("react");
  const { View } = require("react-native");
  const held = new Map();
  const clipPlayer = {
    missing: false,
    firstFrame: "now",
    release: (uri) => {
      const draw = held.get(uri);
      held.delete(uri);
      if (draw !== undefined) draw();
    },
    reset: () => {
      clipPlayer.missing = false;
      clipPlayer.firstFrame = "now";
      held.clear();
    },
  };
  function ClipStandIn({ uri, playing, onFirstFrame, style }) {
    const drawn = React.useRef(onFirstFrame);
    drawn.current = onFirstFrame;
    React.useEffect(() => {
      if (clipPlayer.firstFrame === "now") drawn.current();
      else held.set(uri, () => drawn.current());
      return () => {
        held.delete(uri);
      };
    }, [uri]);
    return React.createElement(View, { testID: "clip-player", style, uri, playing });
  }
  return {
    clipPlayer,
    get ClipNative() {
      return clipPlayer.missing ? null : ClipStandIn;
    },
  };
});
// The camera screen's camera (53a), modules/pose-camera's Android code. `poseCamera.props` is the newest view's; a test
// hands over the model's answers with `poseCamera.answer(event)` and a stop with `poseCamera.fail(reason)`; `actives`
// lists each `active` it was drawn with; `missing` stands for a copy built before it.
jest.mock("../../src/camera/poseCameraNative", () => {
  const React = require("react");
  const { View } = require("react-native");
  const poseCamera = {
    missing: false,
    props: null,
    actives: [],
    answer: (e) => poseCamera.props?.onPose({ nativeEvent: e }),
    fail: (reason) => poseCamera.props?.onProblem({ nativeEvent: { reason } }),
    reset: () => {
      poseCamera.missing = false;
      poseCamera.props = null;
      poseCamera.actives = [];
    },
  };
  function PoseCameraStandIn(props) {
    poseCamera.props = props;
    poseCamera.actives.push(props.active);
    React.useEffect(
      () => () => {
        if (poseCamera.props === props) poseCamera.props = null;
      },
      [props],
    );
    return React.createElement(View, { testID: "pose-camera", active: props.active });
  }
  return {
    poseCamera,
    get PoseCameraView() {
      return poseCamera.missing ? null : PoseCameraStandIn;
    },
  };
});
// The phone's own code that turns the camera screen with the phone (53q-i), modules/screen-turn's. Missing unless a test says it is
// there, as on a copy of the app built before it: the screen then stays upright. `tilt(gravity)`: the sensor's next reading; `asked`:
// each way the app asked to be shown; `heard`: how many are listening.
jest.mock("../../src/camera/screenTurnNative", () => {
  const listeners = new Set();
  const screenTurn = {
    missing: true,
    asked: [],
    tilt: (gravity) => {
      for (const heard of [...listeners]) heard({ gravity });
    },
    get heard() {
      return listeners.size;
    },
    reset: () => {
      screenTurn.missing = true;
      screenTurn.asked = [];
      listeners.clear();
    },
  };
  const native = {
    turnTo: (way) => {
      screenTurn.asked.push(way);
      return Promise.resolve();
    },
    addListener: (event, heard) => {
      if (event !== "onTilt") throw new Error(event);
      listeners.add(heard);
      return { remove: () => listeners.delete(heard) };
    },
  };
  return {
    screenTurn,
    get screenTurnNative() {
      return screenTurn.missing ? null : native;
    },
  };
});
// The app's sound player (64a-vi, 53b-i), expo-audio's: `played` lists each sound handed to it, in order, `spoken` each of
// the coach's clips, and `lasting` those of them asked as true whenever heard (the camera hunt's B4).
jest.mock("../../src/sound/soundNative", () => {
  const sounds = { played: [], spoken: [], lasting: [], hushed: 0, speaking: false };
  return {
    sounds,
    soundNative: {
      play: (name) => sounds.played.push(name),
      // Each clip is heard to its end at once, as whoever asked is told on a phone.
      speak: (clips, waits, told) => {
        for (const clip of [clips].flat()) {
          sounds.spoken.push(clip);
          if (waits === "lasting") sounds.lasting.push(clip);
          told?.(clip, true);
        }
      },
      hush: () => {
        sounds.hushed += 1;
      },
      // `speaking`: as if a clip were being said.
      speaking: () => sounds.speaking,
    },
  };
});
// A folder's copy's own how-to clips (53k): Node's test runner has no import() of a file, so the same file is required.
jest.mock("../../src/camera/tryClips", () => ({ loadTryClips: () => Promise.resolve(require("../../src/camera/voiceClipsTry").TRY_CLIPS) }));
// The heart rate monitor's Bluetooth (37f-i), modules/heart-rate's Android code. `strap.near`: the monitors in
// reach, each with the bytes it sends (`send(id, bytes, at)` hands one notification over as the Android code
// would, whether it is watched or not: the app's own code must leave out what is not its monitor's).
// `radio`, `allowed` and `missing` stand for Bluetooth off, Nearby devices refused, and a copy built before it;
// `locationOff` for Android 11 and older with Location off (37n). Watching is refused while Nearby devices is, as the
// Android code refuses it: `watches` lists only the watches it took, `asks` counts every watch asked, refused or not.
// `finding`: the Android code is listening for the watched monitor before connecting it (37n).
// An iPhone's own Bluetooth box (41e): `canAsk` while it can still be shown, `askAnswer` what the person presses in it
// ("granted" allows Bluetooth, "blocked" leaves only Settings), `askCount` the times it was shown.
// Pairing (37f-ii-b): `bonded` is the phone's list of paired devices, `pairs` the addresses asked to pair,
// `pairAnswer` what asking says, and `bond(device, state)` hands over one of Android's paired-or-not messages and
// is what asking a device's state says after it (`silent` keeps the message from the app, as a lost one).
jest.mock("../../src/heart/heartNative", () => {
  const fresh = () => ({ radio: "on", allowed: true, locationOff: false, finding: false, asks: 0, missing: false, near: [], watched: null, watches: [], waiting: [], scans: 0, bonded: [], pairs: [], pairAnswer: "started", states: {}, asked: 0, canAsk: false, askAnswer: "granted", askCount: 0 });
  const strap = { ...fresh(), found: new Set(), bonds: new Set() };
  strap.send = (id, bytes, at = Date.now()) => {
    strap.waiting.push({ device: id, at, bytes });
  };
  strap.bond = (device, state, silent = false) => {
    strap.states[device.toUpperCase()] = state;
    if (!silent) for (const listener of strap.bonds) listener({ device, state });
  };
  strap.reset = () => {
    Object.assign(strap, fresh());
    strap.found.clear();
    strap.bonds.clear();
  };
  const native = {
    radio: () => strap.radio,
    allowed: () => strap.allowed,
    canAsk: () => strap.canAsk,
    ask: () => {
      if (!strap.canAsk) return Promise.resolve(strap.allowed ? "granted" : "blocked");
      strap.askCount += 1;
      strap.canAsk = false;
      strap.allowed = strap.askAnswer === "granted";
      return Promise.resolve(strap.askAnswer);
    },
    locationOff: () => strap.locationOff,
    scan: () => {
      if (strap.radio !== "on" || !strap.allowed || strap.locationOff) return false;
      strap.scans += 1;
      for (const one of strap.near) for (const listener of strap.found) listener({ id: one.id, name: one.name, rssi: one.rssi, type: one.type ?? "unknown" });
      return true;
    },
    stopScan: () => undefined,
    watch: (id) => {
      strap.asks += 1;
      if (!strap.allowed) return false;
      strap.watched = id;
      strap.watches.push(id);
      return true;
    },
    unwatch: () => {
      strap.watched = null;
    },
    take: () => {
      const out = strap.waiting;
      strap.waiting = [];
      return out;
    },
    status: () => ({ device: strap.watched, connected: strap.watched !== null, finding: strap.finding }),
    askRadio: () => true,
    bonded: () => [...strap.bonded],
    bondState: (id) => {
      strap.asked += 1;
      return strap.states[id.toUpperCase()] ?? "none";
    },
    pair: (id) => {
      strap.pairs.push(id);
      return strap.pairAnswer;
    },
    addListener: (event, listener) => {
      const set = event === "bond" ? strap.bonds : strap.found;
      set.add(listener);
      return { remove: () => set.delete(listener) };
    },
  };
  return {
    strap,
    get heartNative() {
      return strap.missing ? null : native;
    },
  };
});
// Health Connect's Android code (40a, runs from a watch): `missing` (the default) stands for a phone or a copy without
// it; a test that uses it sets `missing` false and says what is on the phone: `status`, what the person has allowed
// (`granted`), what Android's box allows when asked (`allows`), the sessions held (`held`, each read whole by `whole`),
// and reads each press (`asked`, `opened`, `disconnects`). A session's route (40a-ii) is in `routes` by its id: read
// with it where its `route` is "data"; asked for in Android's own box where it is "consent", which allows it while
// `routeAllowed`, and never answers while `routeHold` (Android closed the app meanwhile); each ask is in `routeAsks`.
// Steps (40b): `stepsStatus` ("available" on Android 14 and later), what Steps' own box allows (`stepsAllows`), each day's
// total Health Connect gives (`stepDays`, as `[day, total]`; `stepsFail` makes the read fail), and each ask (`stepAsks`).
// One Set up (40b): Android's one box for runs and steps allows `allows` and, where the phone counts steps, `stepsAllows`;
// each ask in `allAsks`. `pending` stands for a Disconnect Android finishes only when the app closes.
// Weight (40c): what Weight's own box allows (`weightAllows`, also given by the one Set up box), the weighings held
// (`weighIns`, as `[id, time, kilograms, package, name]`), and each ask (`weightAsks`).
// An iPhone's folder of health files marked out of its backup (40f): the phone's own code, which says yes unless a test says no.
jest.mock("../../src/watch/backupNative", () => ({ keepOutOfBackup: jest.fn(() => true) }));
jest.mock("../../src/watch/healthNative", () => {
  const fresh = () => ({
    missing: true,
    status: "available",
    granted: [],
    allows: ["android.permission.health.READ_EXERCISE", "android.permission.health.READ_DISTANCE"],
    held: [],
    asked: 0,
    opened: [],
    disconnects: 0,
    privacyUrl: null,
    routes: {},
    routeAllowed: true,
    routeHold: false,
    routeAsks: [],
    stepsStatus: "available",
    stepsAllows: ["android.permission.health.READ_STEPS"],
    stepDays: [],
    stepsFail: false,
    stepAsks: 0,
    weightAllows: ["android.permission.health.READ_WEIGHT"],
    weighIns: [],
    weightAsks: 0,
    allAsks: 0,
    pending: false,
    // An iPhone's Apple Health (41f-i): a test hands in the app's own `appleHealthNative` over its own Apple, and the app
    // reads that in place of this Android stand-in.
    apple: null,
  });
  const health = fresh();
  health.whole = (s) => ({ ...s, points: s.route === "data" ? (health.routes[s.id] ?? []) : [], segments: [], heart: [], distance: [[s.startMs, s.endMs, 5000]], kcal: [[s.startMs, s.endMs, 320]] });
  health.reset = () => {
    const whole = health.whole;
    Object.assign(health, fresh());
    health.whole = whole;
  };
  const native = {
    status: () => health.status,
    ownApp: () => "com.kwazo.app",
    granted: () => Promise.resolve(health.granted),
    ask: () => {
      health.asked += 1;
      health.granted = [...health.allows];
      return Promise.resolve(health.granted);
    },
    askAll: () => {
      health.allAsks += 1;
      const given = [...health.allows, ...(health.stepsStatus === "available" ? health.stepsAllows : []), ...health.weightAllows];
      health.granted = [...new Set([...health.granted, ...given])];
      return Promise.resolve(given);
    },
    sessions: (fromMs, toMs) => Promise.resolve(health.held.filter((s) => s.startMs >= fromMs && s.startMs <= toMs)),
    session: (id) => {
      const s = health.held.find((h) => h.id === id);
      return Promise.resolve(s === undefined ? null : health.whole(s));
    },
    askRoute: (id) => {
      health.routeAsks.push(id);
      if (health.routeHold) return new Promise(() => undefined);
      return Promise.resolve(health.routeAllowed ? (health.routes[id] ?? null) : null);
    },
    disconnect: () => {
      health.disconnects += 1;
      health.granted = [];
      return Promise.resolve(true);
    },
    disconnectPending: () => health.pending,
    openSettings: () => {
      health.opened.push("settings");
      return true;
    },
    openStore: () => {
      health.opened.push("store");
      return true;
    },
    setPrivacyUrl: (url) => {
      health.privacyUrl = url;
      return true;
    },
    stepsStatus: () => health.stepsStatus,
    askSteps: () => {
      health.stepAsks += 1;
      health.granted = [...new Set([...health.granted, ...health.stepsAllows])];
      return Promise.resolve(health.stepsAllows);
    },
    stepDays: () => {
      if (health.stepsFail) return Promise.reject(new Error("Health Connect did not answer"));
      return Promise.resolve(health.granted.includes("android.permission.health.READ_STEPS") ? health.stepDays : null);
    },
    askWeight: () => {
      health.weightAsks += 1;
      health.granted = [...new Set([...health.granted, ...health.weightAllows])];
      return Promise.resolve(health.weightAllows);
    },
    weighIns: (fromMs, toMs) =>
      Promise.resolve(health.granted.includes("android.permission.health.READ_WEIGHT") ? health.weighIns.filter(([, at]) => at >= fromMs && at <= toMs) : null),
  };
  return {
    health,
    get healthNative() {
      return health.missing ? null : (health.apple ?? native);
    },
  };
});
// Add card's screenshot block (20d), expo-screen-capture's Android code: a test reads each mark in order (`marks`,
// "on" and "off"), holds the next "on" unanswered (`hold`, then `release()`), and `missing` stands for a copy of the
// app built before it.
jest.mock("../../src/look/screenCaptureNative", () => {
  const screen = { marks: [], missing: false, hold: false, release: () => undefined };
  const native = {
    preventScreenCapture: () => {
      screen.marks.push("on");
      if (!screen.hold) return Promise.resolve();
      return new Promise((resolve) => {
        screen.release = resolve;
      });
    },
    allowScreenCapture: () => {
      screen.marks.push("off");
      return Promise.resolve();
    },
  };
  return {
    screen,
    get screenCaptureNative() {
      return screen.missing ? null : native;
    },
  };
});
// Square's payment page in a tab over the app (20f), expo-web-browser's own code: a test reads each page opened (`opened`),
// says how the tab answers (`answer`: Android's "opened", an iPhone's "cancel" once closed, or "throw"), holds that answer
// until `close()` where `hold` is set (an iPhone's sheet, up until the member closes it), and `missing` stands for a copy
// of the app built before it, which opens the phone's own browser instead.
jest.mock("../../src/look/browserTabNative", () => {
  const tab = { opened: [], answer: "opened", missing: false, hold: false, close: () => undefined };
  const native = {
    openBrowserAsync: (url, options) => {
      tab.opened.push({ url, options });
      if (tab.answer === "throw") return Promise.reject(new Error("no browser"));
      if (!tab.hold) return Promise.resolve({ type: tab.answer });
      return new Promise((resolve) => {
        tab.close = () => resolve({ type: tab.answer });
      });
    },
  };
  return {
    tab,
    get browserTabNative() {
      return tab.missing ? null : native;
    },
  };
});
// The map is MapLibre's, drawn by the phone (37b-i). A test's map is a plain view, and each map drawn
// is kept (`maps`, newest last, `gone` once closed) with what it was given: its style, the shapes of
// each of its sources, its layers, its camera and its markers. A test reads them, and says back what
// the map would (`props.onPress`, `props.onRegionWillChange`).
jest.mock("@maplibre/maplibre-react-native", () => {
  const { createContext, createElement, useContext, useEffect, useRef } = require("react");
  const { View } = require("react-native");
  const maps = [];
  const Drawn = createContext(null);
  function Map(props) {
    const self = useRef(null);
    if (self.current === null) {
      self.current = { props, sources: {}, layers: {}, camera: null, markers: [], gone: false };
      maps.push(self.current);
    }
    self.current.props = props;
    self.current.markers = [];
    useEffect(() => () => {
      self.current.gone = true;
    }, []);
    return createElement(Drawn.Provider, { value: self.current }, createElement(View, { testID: "maplibre-map" }, props.children));
  }
  function GeoJSONSource(props) {
    const map = useContext(Drawn);
    if (map !== null) map.sources[props.id] = props.data;
    return createElement(View, null, props.children);
  }
  function Layer(props) {
    const map = useContext(Drawn);
    if (map !== null) map.layers[props.id] = props;
    return null;
  }
  function Camera(props) {
    const map = useContext(Drawn);
    if (map !== null) map.camera = props;
    return null;
  }
  function Marker(props) {
    const map = useContext(Drawn);
    if (map !== null) map.markers.push(props.lngLat);
    return createElement(View, { testID: "map-marker" }, props.children);
  }
  return { Map, GeoJSONSource, Layer, Camera, Marker, maps };
});
