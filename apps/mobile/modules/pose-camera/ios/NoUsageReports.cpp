// Google's pose library sends Google no usage report from an iPhone (ROADMAP Stage 5 41g; Kd, 2026-10-18: "NOTHING SHOULD BE
// ONLINE ... EXCEPT THE END RESULT"). Android's is stopped by plugins/noUsageReports.js.
//
// As Google builds it for the iPhone (MediaPipeTasksVision 1.0.0), the library asks its logger factory
// (mediapipe::tasks::core::logging::CreateTasksLogger) for a logger each time a model starts. The factory asks Google's own
// usage client to start (ClearcutLoggingClient::Create), which writes the model's usage to files on the phone and uploads
// them to https://play.googleapis.com/log; and when that client cannot start, the factory hands back the library's own
// logger that does nothing (read on GitHub's Mac, 2026-12-14: logging_factory.o compares the answer with absl's OK and
// otherwise makes a TasksDummyLogger). There is no setting for it. So plugins/mediapipeFetcher.js takes Google's client
// (clearcut_logging_client.o) out of the library when the packages are fetched, and this is the one thing anything asked
// of it, under its own name: its start, answered "unavailable". Nothing is gathered, written or sent; the iPhone check
// shows the model reading as before and the app opening no connection.

#include <cstdint>

// Named, never in an unnamed namespace: a function whose answer is of a type only this file knows would be this file's
// alone, and the linker would never see it (GitHub's Mac, 2026-12-14: "Undefined symbols ... ClearcutLoggingClient::Create").
namespace kwazo_no_usage {

/// The answer as the library lays it out (absl::StatusOr<std::unique_ptr<ClearcutLoggingClient>>): its status, then the
/// client, none here. A destructor of its own makes it be handed back in the caller's memory, as the library's is.
struct NoClient {
  std::uintptr_t status;
  void* client;
  ~NoClient() {}
};

/// absl's own way of keeping a status that carries no words: its code two places up, and a one. UNAVAILABLE is 14; OK,
/// 0, is kept as 1, the number the factory compares the answer with.
constexpr std::uintptr_t kUnavailable = (std::uintptr_t{14} << 2) + 1;

}  // namespace kwazo_no_usage

/// ClearcutLoggingClient::Create(ClearcutLoggingClientOptions), by the library's own name. The options are the library's,
/// left to it.
__attribute__((used, visibility("default"))) kwazo_no_usage::NoClient KwazoNoUsageClient(void* options)
    __asm__("__ZN9mediapipe5tasks4core7logging15google_internal21ClearcutLoggingClient6CreateENS3_28ClearcutLoggingClientOptionsE");

kwazo_no_usage::NoClient KwazoNoUsageClient(void* /* options */) {
  return kwazo_no_usage::NoClient{kwazo_no_usage::kUnavailable, nullptr};
}
