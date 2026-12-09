// An Expo config plugin for every build (app.config.ts; ROADMAP Stage 5 41a). Google's iPhone pose library hides its own
// copy of Google's download helper, GTMSessionFetcher, inside the library the app must load whole
// (libMediaPipeTasksCommon_*_graph.a: GTMSessionFetcher.o, GTMSessionFetcherService.o, GTMSessionUploadFetcher.o).
// Google's sign-in package brings the helper too, at the version it is built for (5.3.1 on 2026-12-08), so the iPhone
// app was refused at its last step: "ld: 199 duplicate symbols" (the iPhone check's second run, 2026-12-08). This takes
// the pose library's copy out when the packages are fetched, so the app holds one, sign-in's own. The pose library reads
// its model from a file; it uses the helper only to send Google its usage report (seen in the check's third run), which
// 41g stops before the library reaches anybody's iPhone. The check's pose trial proves at every change that the library
// still reads its clip on sign-in's copy.
// Only where both are in the build: a build without the pose library, or without sign-in's helper, is left as it is.
const { withPodfile } = require("expo/config-plugins");

const MARK = "# mediapipeFetcher (apps/mobile/plugins/mediapipeFetcher.js)";
const END = "# mediapipeFetcher end";
const OBJECTS = ["GTMSessionFetcher.o", "GTMSessionFetcherService.o", "GTMSessionUploadFetcher.o"];

const RUBY = `    ${MARK}
    graph_libraries = Dir[File.join(installer.sandbox.root.to_s, 'MediaPipeTasksCommon', 'frameworks', 'graph_libraries', '*.a')]
    if graph_libraries.any? && installer.pod_targets.any? { |t| t.pod_name == 'GTMSessionFetcher' }
      require 'tmpdir'
      fetcher_objects = ${JSON.stringify(OBJECTS).replace(/"/g, "'")}
      graph_libraries.each do |library|
        archs = \`lipo -archs "#{library}"\`.split
        Dir.mktmpdir do |dir|
          thins = archs.map do |arch|
            thin = File.join(dir, "#{arch}.a")
            if archs.length > 1
              system('lipo', library, '-thin', arch, '-output', thin, exception: true)
            else
              FileUtils.cp(library, thin)
            end
            5.times do
              present = fetcher_objects & \`ar -t "#{thin}"\`.split("\\n")
              break if present.empty?
              system('ar', '-d', thin, *present, exception: true)
            end
            left = fetcher_objects & \`ar -t "#{thin}"\`.split("\\n")
            raise "mediapipeFetcher: #{left.join(', ')} still in #{File.basename(library)} (#{arch})" unless left.empty?
            system('ranlib', '-no_warning_for_no_symbols', thin, exception: true)
            thin
          end
          if archs.length > 1
            system('lipo', '-create', *thins, '-output', library, exception: true)
          else
            FileUtils.cp(thins[0], library)
          end
        end
        Pod::UI.puts "[KWAZO] The pose library's own copy of GTMSessionFetcher taken out of #{File.basename(library)}"
      end
    end
    ${END}`;

/** The Podfile with the block first in its post_install, once however often it runs. */
function withFetcherTakenOut(podfile) {
  const lines = podfile.split("\n");
  const start = lines.indexOf(`    ${MARK}`);
  const end = lines.indexOf(`    ${END}`);
  const kept = start === -1 || end === -1 ? lines : [...lines.slice(0, start), ...lines.slice(end + 1)];
  const at = kept.findIndex((line) => /^\s*post_install do \|installer\|/.test(line));
  if (at === -1) throw new Error("mediapipeFetcher: the Podfile has no post_install to take the pose library's copy out in.");
  return [...kept.slice(0, at + 1), ...RUBY.split("\n"), ...kept.slice(at + 1)].join("\n");
}

function mediapipeFetcher(config) {
  return withPodfile(config, (c) => {
    c.modResults.contents = withFetcherTakenOut(c.modResults.contents);
    return c;
  });
}

module.exports = mediapipeFetcher;
module.exports.withFetcherTakenOut = withFetcherTakenOut;
module.exports.OBJECTS = OBJECTS;
