# Building the app on a fresh sandbox (2026-12-08)

A sandbox reset restores tracked files and nothing else. This is what it took to get from a clean
checkout to an installable APK, in the order that works, on the 1 CPU / 2 GB box.

## Toolchain (about 5 minutes, once per sandbox)

```sh
mkdir -p ~/dl && cd ~/dl
curl -sSL -o jdk17.tar.gz "https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse"
curl -sSL -o gradle.zip "https://services.gradle.org/distributions/gradle-7.6.4-bin.zip"
curl -sSL -o cmdline.zip "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
tar xzf jdk17.tar.gz && unzip -q gradle.zip -d ~
mkdir -p ~/sdk/cmdline-tools && unzip -q cmdline.zip -d ~/sdk/cmdline-tools && mv ~/sdk/cmdline-tools/cmdline-tools ~/sdk/cmdline-tools/latest
export JAVA_HOME=~/dl/jdk-17.0.21.1+2 ANDROID_HOME=~/sdk
yes | $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager --sdk_root=$ANDROID_HOME 'platforms;android-33' 'build-tools;33.0.1' 'platform-tools'
```

Firebase: a placeholder `android/app/google-services.json` naming project `rafeeq-cv`, number
`32466981374` and package `app.cvbuilder.local`, with one `client_type: 3` OAuth client, is enough to
build and run. It is gitignored and is not evidence about Firebase behaviour.

## The build fits only with these flags

One `gradle :app:assembleDebug` does not fit in a single 112-second command on 1 CPU, and a build left
running at the end of a command is killed, which loses the Kotlin compile and restarts it next time.
Warm the modules separately, then assemble; completed tasks are cached between calls.

```sh
cd android
G="$HOME/gradle-7.6.4/bin/gradle --no-daemon --configure-on-demand -Dorg.gradle.jvmargs=-Xmx1400m\ -XX:MaxMetaspaceSize=400m\ -XX:TieredStopAtLevel=1\ -XX:+UseSerialGC"
$G :core:compileKotlin          # ~48 s warm
$G :app:compileDebugKotlin      # ~1 m 43 s
$G :app:assembleDebug           # finish here, ~20 s once the dex steps are cached
```

Do **not** add `--offline` to `assembleDebug`: the runtime classpath needs jars the compile classpath
never fetched (grpc-context, okio, gson, perfmark, annotations, animal-sniffer) and the build dies in
`:app:mergeDebugJavaResource` with "No cached version available for offline mode".

## Proving the APK is the real one

```sh
unzip -l app/build/outputs/apk/debug/app-debug.apk | grep -E 'libcvtypst|template.typ|Noto'
unzip -p app/build/outputs/apk/debug/app-debug.apk assets/pdf/template.typ | sha256sum   # 44cfd87af537...
$ANDROID_HOME/build-tools/33.0.1/aapt2 dump badging app-debug.apk | head -3
$ANDROID_HOME/build-tools/33.0.1/apksigner verify --print-certs app-debug.apk
```

The debug APK is signed with the box's own debug key, so it will not install over a build signed with
another key (the release identity is `11c8c454…`). Expect "App not installed" on such a phone and say
so before anyone taps it.

## Where the build went

`/downloads/` is temporary. The Drive tool refuses files over 25 MB and this APK is 41 MB, so the
durable copy is a prerelease asset on the private repo (`build-2026-12-08-integrate-v1`).
