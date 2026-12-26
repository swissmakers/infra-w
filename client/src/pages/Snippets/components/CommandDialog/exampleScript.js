export const EXAMPLE_SCRIPT = `@INFRA-W:STEP "Getting user preferences"
@INFRA-W:INPUT APP_NAME "Which application would you like to install?" "nginx"
@INFRA-W:SELECT INSTALL_TYPE "Choose installation type" stable testing "development version"

if [ "$INSTALL_TYPE" = "development version" ]; then
    @INFRA-W:WARN "Development version may be unstable"
    @INFRA-W:CONFIRM "Are you sure you want to continue with development version?"

    if [ "$INFRA_W_CONFIRM_RESULT" = "Yes" ]; then
         @INFRA-W:INFO "Setting up development environment"
    fi
else
    @INFRA-W:STEP "Standard installation process"
    echo "Installing stable version of $APP_NAME..."
fi

@INFRA-W:SUMMARY "System Information" "OS" "$(lsb_release -d | cut -f2)" "User" "$(whoami)" "Memory" "$(free -h | grep '^Mem:' | awk '{print $2}')"`;
