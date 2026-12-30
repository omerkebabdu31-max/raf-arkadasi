# Raf Arkadaşı — iOS Uygulaması ve App Store Yayın Rehberi

Bu proje iki farklı şekilde iPhone ve iPad'de uygulama gibi kullanılabilir:

1. **Hemen Şimdi (Ücretsiz, App Store beklemeden — PWA)**
   Uygulama artık **iOS uyumlu PWA** olarak yapılandırılmıştır (`apple-touch-icon.png`, manifest, çevrimdışı servis çalışanı, çentik/Dynamic Island uyumu ve uygulama içi **iPhone'a Ekle** rehberi).
   - iPhone'da **Safari** ile yayınlanan uygulama bağlantısını açın.
   - Alt çubuktaki **Paylaş** simgesine dokunun → **Ana Ekrana Ekle** → **Ekle**.
   - Raf Arkadaşı, kendi simgesiyle tam ekran uygulama olarak açılır.

2. **Apple App Store'da Yayınlama (Capacitor + Xcode)**
   AI Studio ortamı Linux üzerinde çalıştığı için imzalı bir `.ipa` dosyası burada doğrudan derlenemez; Apple App Store derlemesi için bir **Mac** ve **Xcode** gerekir. Proje bunun için `capacitor.config.ts` ve `public/app-store-icon-1024.png` (1024×1024 şeffaflıksız ikon) ile hazır hale getirilmiştir.

### Gereksinimler
- **Apple Developer Program** üyeliği (yıllık 99 USD — `developer.apple.com`)
- **macOS** bilgisayar ve güncel **Xcode** (App Store'dan ücretsiz)
- **Node.js** (18 veya üzeri) ve **CocoaPods** (`sudo gem install cocoapods`)
- Uygulamanın yayınlanmış **HTTPS** adresi (backend API ve Cloud SQL bağlantısının çalışması için)

### Adım Adım App Store'a Yükleme

1. **Projeyi Mac bilgisayarınıza indirin** (GitHub'a aktarıp `git clone` yapabilir veya zip olarak indirebilirsiniz).

2. **Bağımlılıkları ve Capacitor iOS paketlerini kurun:**
   ```bash
   npm install
   npm install @capacitor/core @capacitor/ios
   npm install -D @capacitor/cli
   ```

3. **Canlı backend adresini bağlayın:**
   `capacitor.config.ts` içindeki `server.url` satırının yorumunu kaldırıp yayınladığınız **HTTPS** adresinizi yazın (böylece `/api/*` PostgreSQL istekleri doğrudan çalışır).

4. **Web derlemesini alın ve iOS projesini oluşturun:**
   ```bash
   npm run build
   npx cap add ios
   npx cap sync ios
   ```

5. **Uygulama simgesini ekleyin:**
   `public/app-store-icon-1024.png` dosyasını Xcode'da `ios/App/App/Assets.xcassets/AppIcon.appiconset` içine sürükleyin.

6. **Xcode'da açıp imzalayın:**
   ```bash
   npx cap open ios
   ```
   - Sol panelden **App** hedefini → **Signing & Capabilities** sekmesini açın.
   - **Team** olarak Apple Developer hesabınızı seçin.
   - **Bundle Identifier** değerini benzersiz yapın (ör. `com.sizinadiniz.rafarkadasi`).

7. **Önemli App Store Kuralları (Reddedilmemek İçin):**
   - **Giriş Seçenekleri (Guideline 4.8):** Uygulamada Google ile giriş olduğundan, Apple incelemesi sırasında **Sign in with Apple** eklemeniz istenebilir.
   - **Hesap Silme (Guideline 5.1.1(v)):** Kullanıcıların hesaplarını uygulama içinden silebilme seçeneği sunmanız önerilir.
   - **Güvenli Web Görünümü:** Yayınlanan canlı `https://` sunucunun sürekli aktif olduğundan ve Google OAuth izinli alan adlarına eklendiğinden emin olun.

8. **Archive & App Store Connect'e Gönderme:**
   - Xcode üst barında cihaz olarak **Any iOS Device (arm64)** seçin.
   - Menüden **Product → Archive** tıklayın.
   - Açılan **Organizer** penceresinde **Distribute App → App Store Connect → Upload** adımlarını izleyin.

9. **TestFlight ve İncelemeye Gönderme:**
   - `appstoreconnect.apple.com` adresine girip uygulamanızı oluşturun.
   - Önce **TestFlight** üzerinden kendi iPhone'unuza yükleyip test edin.
   - Ekran görüntüleri, açıklama, gizlilik politikası URL'si ve destek e-postası alanlarını doldurup **Submit for Review** düğmesine basın.
