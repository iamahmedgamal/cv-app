# JNI: libtypstjni.so binds to this exact class and method name.
-keep class app.cv.pdf.TypstNative { *; }
-keepclassmembers class app.cv.pdf.TypstNative { native <methods>; }
# kotlinx.serialization: keep generated serializers and companions for the schema models.
-keepattributes *Annotation*, InnerClasses, Signature
-keepclassmembers class cv.core.** { *** Companion; }
-keepclasseswithmembers class cv.core.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class cv.core.**$$serializer { *; }
-dontwarn kotlinx.serialization.**
-keep class cv.app.AppViewModel { <init>(android.app.Application); }
