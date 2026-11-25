<?php
/**
 * Plugin Name: Unified7 Runner Control
 * Description: Secure WordPress admin panel for Unified7 runner health and CI dispatch.
 * Version: 0.1.0
 */
if (!defined('ABSPATH')) exit;

class Unified7_Runner_Control {
  const OPT_URL = 'u7_runner_api_url';
  const OPT_TOKEN = 'u7_runner_api_token';
  public function __construct() {
    add_action('admin_menu', [$this, 'menu']);
    add_action('admin_init', [$this, 'settings']);
    add_action('admin_post_u7_runner_ci', [$this, 'dispatch']);
  }
  public function menu() {
    add_menu_page('Unified7 Runner', 'Unified7 Runner', 'manage_options', 'unified7-runner', [$this, 'page'], 'dashicons-controls-play');
  }
  public function sanitize_url($value) {
    $parts = wp_parse_url(esc_url_raw((string)$value));
    if (!is_array($parts) || ($parts['scheme'] ?? '') !== 'https' ||
        ($parts['host'] ?? '') !== 'unified7-wszf.onrender.com' ||
        ($parts['path'] ?? '') !== '/api/runner') {
      return '';
    }
    return 'https://unified7-wszf.onrender.com/api/runner';
  }
  public function settings() {
    register_setting('u7_runner_settings', self::OPT_URL, ['sanitize_callback' => [$this, 'sanitize_url']]);
    register_setting('u7_runner_settings', self::OPT_TOKEN, ['sanitize_callback' => function($v) { $v = sanitize_text_field($v); return $v !== '' ? $v : get_option(self::OPT_TOKEN, ''); }]);
  }
  private function api($path, $method = 'GET', $body = null) {
    $base = rtrim($this->sanitize_url(get_option(self::OPT_URL, 'https://unified7-wszf.onrender.com/api/runner')), '/');
    $token = (string)get_option(self::OPT_TOKEN, '');
    if (!$base || !$token) return new WP_Error('missing_config', 'Configure the API URL and token first.');
    $args = ['method' => $method, 'timeout' => 15, 'headers' => ['X-Runner-Control-Token' => $token, 'Accept' => 'application/json']];
    if ($body !== null) { $args['headers']['Content-Type'] = 'application/json'; $args['body'] = wp_json_encode($body); }
    return wp_safe_remote_request($base . $path, $args);
  }
  public function dispatch() {
    if (!current_user_can('manage_options')) wp_die('Forbidden', 403);
    check_admin_referer('u7_runner_ci');
    $response = $this->api('/ci/dispatch', 'POST', ['workflow' => 'runner-ci.yml']);
    $msg = is_wp_error($response) ? $response->get_error_message() : (wp_remote_retrieve_response_code($response) === 202 ? 'CI workflow dispatch accepted.' : 'CI dispatch failed: ' . wp_remote_retrieve_body($response));
    set_transient('u7_runner_notice', $msg, 60);
    wp_safe_redirect(admin_url('admin.php?page=unified7-runner')); exit;
  }
  public function page() {
    if (!current_user_can('manage_options')) return;
    $response = $this->api('/status');
    $status = is_wp_error($response) ? $response->get_error_message() : wp_remote_retrieve_body($response);
    ?>
    <div class="wrap"><h1>Unified7 Runner Control</h1>
      <?php if ($notice = get_transient('u7_runner_notice')) { delete_transient('u7_runner_notice'); echo '<div class="notice notice-info"><p>' . esc_html($notice) . '</p></div>'; } ?>
      <h2>Connection</h2><pre style="white-space:pre-wrap"><?php echo esc_html($status); ?></pre>
      <h2>Settings</h2><form method="post" action="options.php"><?php settings_fields('u7_runner_settings'); ?>
        <table class="form-table"><tr><th>Runner API URL</th><td><input class="regular-text" type="url" name="<?php echo esc_attr(self::OPT_URL); ?>" value="<?php echo esc_attr(get_option(self::OPT_URL, '')); ?>" placeholder="https://your-api-host/api/runner"></td></tr>
        <tr><th>Control token</th><td><input class="regular-text" type="password" autocomplete="new-password" name="<?php echo esc_attr(self::OPT_TOKEN); ?>" value="" placeholder="Leave blank to keep saved token"></td></tr></table><?php submit_button('Save settings'); ?></form>
      <h2>CI</h2><form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>"><?php echo '<input type="hidden" name="action" value="u7_runner_ci">'; wp_nonce_field('u7_runner_ci'); ?><?php submit_button('Dispatch CI workflow'); ?></form>
      <p>Dispatch is limited to the configured CI workflow. This panel does not expose deployment, financial, wallet, or ledger operations.</p>
    </div><?php
  }
}
register_activation_hook(__FILE__, function() {
  if (!get_option('u7_runner_api_url')) {
    add_option('u7_runner_api_url', 'https://unified7-wszf.onrender.com/api/runner', '', false);
  }
});
new Unified7_Runner_Control();
