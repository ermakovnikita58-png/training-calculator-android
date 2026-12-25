#!/usr/bin/env bash
set -euo pipefail
mkdir -p test-results
adb logcat -v threadtime > test-results/emulator-live-logcat.txt 2>&1 &
logcat_pid=$!
vmstat 5 > test-results/runner-memory.txt &
memory_pid=$!
cleanup() {
  local status=$?
  set +e
  kill "$logcat_pid" "$memory_pid" 2>/dev/null
  timeout 10 adb shell settings put system font_scale 1.0
  timeout 15 adb logcat -d -t 2500 > test-results/emulator-logcat.txt
  timeout 15 adb exec-out screencap -p > test-results/emulator-screen.png
  timeout 20 adb pull /sdcard/Android/data/ru.trainingcalculator.app/files/ux-v2 test-results/android-ux-v2
  if [[ "$BASE_VERSION_CODE" == 31 || "$BASE_VERSION_CODE" == 32 || "$BASE_VERSION_CODE" == 34 || "$BASE_VERSION_CODE" == 35 || "$BASE_VERSION_CODE" == 36 || "$BASE_VERSION_CODE" == 37 ]]; then
    timeout 20 adb pull /sdcard/Android/data/ru.trainingcalculator.app/files/cycle-theme/. test-results/android-cycle-theme
  fi
  ps -eo pid,ppid,%cpu,%mem,rss,args > test-results/runner-processes.txt
  df -h > test-results/runner-disk.txt
  sudo dmesg -T | tail -80 > test-results/runner-kernel.txt
  exit "$status"
}
trap cleanup EXIT
app=ru.trainingcalculator.app
runner="$app.test/androidx.test.runner.AndroidJUnitRunner"
# Let the Google APIs image finish its first launcher initialization before
# taking it offline. This is emulator setup, not an app permission change.
for attempt in {1..5}; do
  if timeout 20 adb wait-for-device &&
     adb shell input keyevent KEYCODE_WAKEUP &&
     adb shell wm dismiss-keyguard &&
     timeout 25 adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.HOME; then
    break
  fi
  if [[ "$attempt" == 5 ]]; then exit 1; fi
  sleep 3
done
sleep 15
# API 34 can restart its Google Fonts provider during first-boot provisioning,
# killing attached WebViews. Let the system settle before installing either APK.
if [[ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" == 34 ]]; then
  provider="$(adb shell pidof com.google.android.gms.persistent | tr -d '\r' || true)"
  for attempt in {1..20}; do
    sleep 5
    current="$(adb shell pidof com.google.android.gms.persistent | tr -d '\r' || true)"
    if [[ -n "$current" && "$current" != "$provider" ]]; then break; fi
  done
fi

instrument() {
  local name=$1
  shift
  printf 'Instrumentation stage %s at %s\n' "$name" "$(date -Iseconds)"
  timeout 360 adb shell am instrument -w -r "$@" "$runner" | tee "test-results/$name.txt"
  grep -Eq '^OK \([1-9][0-9]* tests?\)' "test-results/$name.txt"
}

record_cold_start() {
  local remote=/sdcard/forge-cold-start.mp4
  adb shell am force-stop "$app"
  adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.HOME
  adb shell screenrecord --time-limit 6 --bit-rate 1500000 "$remote" &
  local recorder=$!
  sleep 1
  adb shell am start -W -n "$app/.MainActivity" | tee test-results/cold-start.txt
  wait "$recorder"
  adb pull "$remote" test-results/android-cycle-theme/after-cold-start.mp4
  # The center crop excludes the status/navigation areas and the launcher search bar.
  ffmpeg -v error -i test-results/android-cycle-theme/after-cold-start.mp4 \
    -vf "fps=30,crop=iw/2:ih/3:iw/4:ih/3,scale=32:32" -pix_fmt rgb24 -f rawvideo test-results/cold-start.rgb
  python3 - <<'PY'
from pathlib import Path
pixels = Path('test-results/cold-start.rgb').read_bytes()
frame_bytes = 32 * 32 * 3
assert len(pixels) >= 30 * frame_bytes and len(pixels) % frame_bytes == 0
brightest = 0.0
for start in range(0, len(pixels), frame_bytes):
    frame = pixels[start:start+frame_bytes]
    white = sum(min(r,g,b) >= 235 for r,g,b in zip(frame[0::3], frame[1::3], frame[2::3]))
    brightest = max(brightest, white / (32 * 32))
print(f'Cold launch: frames={len(pixels)//frame_bytes}; highest near-white share in center={brightest:.3f}')
assert brightest < 0.5
PY
}

baseline="$RUNNER_TEMP/forge-baseline.apk"
candidate="$RUNNER_TEMP/forge-candidate.apk"
signer="$ANDROID_HOME/build-tools/35.0.0/apksigner"
"$signer" verify --print-certs "$baseline" | tee test-results/baseline-signer.txt
"$signer" verify --print-certs "$candidate" | tee test-results/candidate-signer.txt
diff <(grep 'Signer #1 certificate SHA-256 digest:' test-results/baseline-signer.txt) <(grep 'Signer #1 certificate SHA-256 digest:' test-results/candidate-signer.txt)
sha256sum "$baseline" "$candidate" > test-results/apk-SHA256SUMS
adb shell getprop ro.build.version.sdk | tee test-results/android-api.txt
timeout 120 adb install --no-incremental "$baseline"
timeout 120 adb install --no-incremental "$RUNNER_TEMP/forge-instrumentation.apk"
if [[ "$BASE_VERSION_CODE" == 35 ]]; then
  [[ "${GITHUB_ACTIONS:-}" == true && "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]]
  adb shell cmd uimode night no
  adb shell wm density 320
  adb shell wm size 800x1656
  instrument layout-before -e forgeCycleTheme layout-before -e class "$app.CycleAppearanceTest#screenLayoutAndPrograms"
  adb pull "/sdcard/Android/data/$app/files/cycle-theme" test-results/android-cycle-theme
  adb shell am force-stop "$app"
  adb shell wm size reset
  adb shell wm density reset
fi
if [[ "$BASE_VERSION_CODE" == 31 ]]; then
  adb shell cmd uimode night no
  adb shell settings put secure show_ime_with_hard_keyboard 1
  instrument cycle-theme-before -e forgeCycleTheme before -e class "$app.CycleAppearanceTest#baselinePickerAndMenus"
  adb pull "/sdcard/Android/data/$app/files/cycle-theme" test-results/android-cycle-theme
  # The screenshots used a separate diary. Start the synthetic upgrade fixture in a clean emulator.
  [[ "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]]
  adb shell pm clear "$app"
fi
if [[ "$BASE_VERSION_CODE" == 38 ]]; then
  # The populated and empty upgrade tests share only the ephemeral Actions AVD.
  [[ "${GITHUB_ACTIONS:-}" == true && "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]]
  audit() {
    instrument "audit-$1" -e forgeUpgrade "audit-$1" -e class "$app.UpgradePersistenceTest#decemberAudit"
    adb shell am force-stop "$app"
  }
  adb shell cmd connectivity airplane-mode enable
  adb shell svc wifi disable
  audit seed
  timeout 120 adb install --no-incremental -r "$candidate"
  grep -q '^Active default network: none' <(adb shell dumpsys connectivity)
  audit verify
  audit finish
  audit history
  # Restore a matching instrumentation package for each independent installation.
  adb uninstall "$app.test"
  adb uninstall "$app"
  timeout 120 adb install --no-incremental "$baseline"
  timeout 120 adb install --no-incremental "$RUNNER_TEMP/forge-instrumentation.apk"
  audit empty
  timeout 120 adb install --no-incremental -r "$candidate"
  audit empty-upgrade
  adb uninstall "$app.test"
  adb uninstall "$app"
  timeout 120 adb install --no-incremental "$candidate"
  timeout 120 adb install --no-incremental "$RUNNER_TEMP/forge-instrumentation.apk"
  audit clean
  exit 0
fi
instrument upgrade-seed -e forgeUpgrade seed -e forgeBaseCode "$BASE_VERSION_CODE" -e class "$app.UpgradePersistenceTest#seedPreviousVersion"
if [[ "$BASE_VERSION_CODE" == 34 ]]; then
  adb shell cmd uimode night no
  adb shell wm density 320
  adb shell wm size 780x1688
  adb shell settings put secure show_ime_with_hard_keyboard 1
  instrument hub-before -e forgeCycleTheme hub-before -e class "$app.CycleAppearanceTest#previousHubRoutes"
  adb pull "/sdcard/Android/data/$app/files/cycle-theme" test-results/android-cycle-theme
fi
if [[ "$BASE_VERSION_CODE" == 32 ]]; then
  adb shell cmd uimode night no
  instrument classic-before -e forgeCycleTheme classic-before -e class "$app.CycleAppearanceTest#savedClassicPlanBeforeUpgrade"
  adb pull "/sdcard/Android/data/$app/files/cycle-theme" test-results/android-cycle-theme
fi
adb shell am force-stop "$app"
timeout 120 adb install --no-incremental -r "$candidate"
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
for attempt in {1..20}; do
  adb shell dumpsys connectivity > test-results/emulator-connectivity.txt
  if grep -q '^Active default network: none' test-results/emulator-connectivity.txt; then break; fi
  sleep 1
done
grep -q '^Active default network: none' test-results/emulator-connectivity.txt
if [[ "$BASE_VERSION_CODE" == 32 ]]; then
  instrument classic-after -e forgeCycleTheme classic-after -e class "$app.CycleAppearanceTest#savedClassicPlanAfterUpgrade"
fi
instrument upgrade-verify -e forgeUpgrade verify -e forgeBaseCode "$BASE_VERSION_CODE" -e class "$app.UpgradePersistenceTest#verifyCandidateVersion"
adb shell am force-stop "$app"
instrument offline-relaunch -e forgeUpgrade verify -e forgeBaseCode "$BASE_VERSION_CODE" -e class "$app.UpgradePersistenceTest#verifyCandidateVersion"
if [[ "$BASE_VERSION_CODE" == 34 ]]; then
  instrument hub-after -e forgeCycleTheme hub-after -e class "$app.CycleAppearanceTest#upgradedHubAndIme"
  adb shell am force-stop "$app"
  instrument hub-closed -e forgeCycleTheme hub-closed -e class "$app.CycleAppearanceTest#savedDraftDoesNotCoverNextLaunch"
  adb pull "/sdcard/Android/data/$app/files/cycle-theme/." test-results/android-cycle-theme
  adb shell wm size reset
  adb shell wm density reset
fi
if [[ "$BASE_VERSION_CODE" == 26 || "$BASE_VERSION_CODE" == 27 ]]; then exit 0; fi
adb shell settings put secure show_ime_with_hard_keyboard 1
if [[ "$BASE_VERSION_CODE" == 31 ]]; then
  record_cold_start | tee test-results/cold-start-frames.txt
fi
instrument offline-device -e notClass "$app.UpgradePersistenceTest"
adb pull "/sdcard/Android/data/$app/files/ux-v2" test-results/android-ux-v2
adb shell settings put system font_scale 1.5
adb shell am force-stop "$app"
instrument system-text-scale -e forgeFontScale verify -e class "$app.NavigationBackTest#systemFontScaleIsAppliedToTheProductScreen"
adb shell settings put system font_scale 1.0
adb shell am force-stop "$app"
instrument upgrade-cycles -e forgeUpgrade cycles -e class "$app.UpgradePersistenceTest#verifyCycleAfterUpgrade"

adb shell getprop qemu.hw.mainkeys
adb shell cmd overlay enable-exclusive --category --user current com.android.internal.systemui.navbar.gestural
for attempt in {1..20}; do
  if [[ "$(adb shell settings get secure navigation_mode | tr -d '\r')" == 2 ]]; then
    break
  fi
  sleep 1
done
if ! instrument gesture-back -e forgeBackInput gesture -e class "$app.NavigationBackTest#systemBackClosesCardThenReturnsThroughPages"; then
  adb shell dumpsys activity service com.android.systemui/.SystemUIService > test-results/gesture-systemui.txt
  exit 1
fi

if [[ "$BASE_VERSION_CODE" == 31 ]]; then
  # Capture with a dedicated draft after the general navigation and upgrade regressions.
  instrument cycle-theme-after -e forgeCycleTheme after -e class "$app.CycleAppearanceTest#appThemeCalendarAndKeyboard"
  instrument cycle-theme-gesture -e forgeCycleTheme gesture -e class "$app.CycleAppearanceTest#calendarDismissesWithAndroidGesture"
  adb shell settings put system font_scale 1.5
  adb shell am force-stop "$app"
  instrument cycle-theme-scale -e forgeCycleTheme scale -e class "$app.CycleAppearanceTest#enlargedCalendarAndWeekGrid"
fi

if [[ "$BASE_VERSION_CODE" == 34 ]]; then
  # The upgrade above used a populated diary. Only reset our own ephemeral CI AVD
  # for the independent empty-install check, using the very same signed APK.
  [[ "${GITHUB_ACTIONS:-}" == true && "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]]
  adb shell wm density 320
  adb shell wm size 780x1688
  adb uninstall "$app.test"
  adb uninstall "$app"
  timeout 120 adb install --no-incremental "$candidate"
  timeout 120 adb install --no-incremental "$RUNNER_TEMP/forge-instrumentation.apk"
  grep -q '^Active default network: none' <(adb shell dumpsys connectivity)
  instrument hub-clean -e forgeCycleTheme hub-clean -e class "$app.CycleAppearanceTest#cleanGraphiteWorkout"
  adb pull "/sdcard/Android/data/$app/files/cycle-theme/." test-results/android-cycle-theme
  adb shell am force-stop "$app"
  adb shell wm size 640x1600
  adb shell settings put system font_scale 1.5
  adb shell cmd uimode night no
  instrument hub-restart -e forgeCycleTheme hub-narrow -e class "$app.CycleAppearanceTest#narrowGraphiteRestore"
fi

if [[ "$BASE_VERSION_CODE" == 35 ]]; then
  adb shell am force-stop "$app"
  adb shell wm density 320
  adb shell wm size 800x1656
  adb shell settings put system font_scale 1.0
  adb shell cmd uimode night no
  instrument layout-after -e forgeCycleTheme layout-after -e class "$app.CycleAppearanceTest#screenLayoutAndPrograms"
  adb shell am force-stop "$app"
  instrument layout-restart -e forgeCycleTheme layout-restart -e class "$app.CycleAppearanceTest#screenLayoutAfterRestart"
fi

if [[ "$BASE_VERSION_CODE" == 36 || "$BASE_VERSION_CODE" == 37 ]]; then
  adb shell am force-stop "$app"
  adb shell wm density 320
  adb shell wm size 780x1688
  adb shell settings put system font_scale 1.0
  adb shell cmd uimode night no
  theme=weekly-after
  if [[ "$BASE_VERSION_CODE" == 37 ]]; then theme=orange-after; fi
  instrument weekly-after -e forgeCycleTheme "$theme" -e class "$app.CycleAppearanceTest#weeklyUpgrade"
  adb shell am force-stop "$app"
  instrument weekly-restart -e forgeCycleTheme weekly-restart -e class "$app.CycleAppearanceTest#weeklyAfterRestart"
fi
