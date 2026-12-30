# Tarih Takip

İsim, soyisim ve tarih takibi. Uzak tarih yeşil, yaklaşan sarı, gelen veya geçen kırmızı görünür.

Derleme adımı yoktur. `python3 -m http.server` ile açılır, testler `npm test` ile çalışır.

## Google girişi ve kişisel veritabanı

1. [Firebase Console](https://console.firebase.google.com)'da proje oluşturun.
2. **Authentication > Sign-in method**: Google'ı açın.
3. **Authentication > Settings > Authorized domains**: `hamidemredirim.github.io` ekleyin.
4. **Firestore Database**: production modunda oluşturun, **Rules** sekmesine `firestore.rules` içeriğini yapıştırıp yayınlayın.
5. **Project settings > Your apps**: Web uygulaması ekleyin, verilen `firebaseConfig` değerini `firebase-config.js` dosyasına yazın.

Ayar girilene kadar kayıtlar yalnızca kullanılan tarayıcıda (localStorage) durur.
