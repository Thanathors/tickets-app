package app.davids;

import android.content.Context;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.GeneralSecurityException;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Reads todo.json from the private data repo and keeps every to-do that has a due date (tickets have none). */
final class Fetcher {
    private static String get(Context c, String file) throws Exception {
        String url = "https://api.github.com/repos/" + Store.owner(c) + "/" + Store.repo(c) + "/contents/" + file
                + "?ref=" + Store.branch(c);
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(15000); h.setReadTimeout(20000);
        h.setRequestProperty("Authorization", "Bearer " + Store.token(c));
        h.setRequestProperty("Accept", "application/vnd.github.raw+json");
        int code = h.getResponseCode();
        if (code == 401 || code == 403) throw new Exception("GitHub rejected the token (" + code + ")");
        if (code == 404) throw new Exception(file + " not found in " + Store.owner(c) + "/" + Store.repo(c));
        if (code != 200) throw new Exception("GitHub error " + code);
        try (InputStream in = h.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return unseal(out.toString("UTF-8"), Store.key(c));
        }
    }

    /** Same format as js/github.js: "DAVIDS1:" + base64(12-byte nonce + AES-GCM ciphertext). Plain files pass through. */
    private static String unseal(String text, String key) throws Exception {
        if (!text.startsWith("DAVIDS1:")) return text;
        if (key.isEmpty()) throw new Exception("The data key is missing: open the app's Settings");
        byte[] all = Base64.decode(text.substring(8), Base64.DEFAULT);
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.DECRYPT_MODE, new SecretKeySpec(Base64.decode(key, Base64.URL_SAFE), "AES"), new GCMParameterSpec(128, all, 0, 12));
        try { return new String(aes.doFinal(all, 12, all.length - 12), "UTF-8"); }
        catch (GeneralSecurityException e) { throw new Exception("The data key doesn't match"); }
    }

    /** Fetch and cache. Returns an error message, or null when it worked. */
    static String refresh(Context c) {
        if (!Store.configured(c)) return "Not connected yet";
        try {
            JSONArray out = new JSONArray();
            JSONArray todos = new JSONObject(get(c, "todo.json")).getJSONArray("items");
            for (int i = 0; i < todos.length(); i++) {
                JSONObject t = todos.getJSONObject(i);
                if (!t.has("due") || t.isNull("due")) continue;
                out.put(new JSONObject().put("title", t.optString("text")).put("due", t.getString("due"))
                        .put("done", t.optBoolean("done")).put("src", "To do"));
            }
            Store.prefs(c).edit().putString("cache", out.toString())
                    .putString("status", "Updated " + new java.text.SimpleDateFormat("MMM d, HH:mm", java.util.Locale.getDefault()).format(new java.util.Date()))
                    .apply();
            return null;
        } catch (Exception e) {
            String m = e.getMessage() == null ? e.toString() : e.getMessage();
            Store.prefs(c).edit().putString("status", "Offline or error: " + m).apply();
            return m;
        }
    }
}
