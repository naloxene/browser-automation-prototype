#!/bin/bash
###############################################################################
# Browser Automation Wrapper Script
#
# Unified interface for all automation templates.
# Handles task routing, logging, error handling, and output formatting.
#
# Usage:
#   ./automate.sh shopping --url="..." [--add-to-cart]
#   ./automate.sh booking --url="..." --date="YYYY-MM-DD" --time="HH:MM"
#   ./automate.sh form --url="..." --data='{"name":"John"}'
#   ./automate.sh extract --url="..." [--all]
###############################################################################

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TEMPLATES_DIR="$SCRIPT_DIR/templates"
LOGS_DIR="$SCRIPT_DIR/logs"
SCREENSHOTS_DIR="$SCRIPT_DIR/screenshots"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Ensure directories exist
mkdir -p "$LOGS_DIR" "$SCREENSHOTS_DIR"

# Log function
log() {
    echo -e "${BLUE}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $*"
}

error() {
    echo -e "${RED}[ERROR]${NC} $*" >&2
}

success() {
    echo -e "${GREEN}[SUCCESS]${NC} $*"
}

warning() {
    echo -e "${YELLOW}[WARNING]${NC} $*"
}

# Show usage
usage() {
    cat << EOF
Browser Automation Wrapper

Usage:
  ./automate.sh <task-type> [options]

Task Types:
  shopping    Extract product info, add to cart
  booking     Check booking availability, fill reservation forms
  form        Auto-fill web forms
  extract     Extract structured data from pages

Examples:
  # Shopping automation
  ./automate.sh shopping --url="https://example.com/product" --add-to-cart

  # Booking automation
  ./automate.sh booking --url="https://booking.com" --date="2026-02-15" --time="19:00" --party-size=2

  # Form fill
  ./automate.sh form --url="https://example.com/contact" --data='{"name":"John","email":"john@example.com"}' --submit

  # Data extraction
  ./automate.sh extract --url="https://example.com" --all
  ./automate.sh extract --url="https://example.com" --table
  ./automate.sh extract --url="https://example.com" --selectors='{"title":"h1","price":".price"}'

Options vary by task type. Run the template directly for detailed help:
  node templates/shopping.js
  node templates/booking.js
  node templates/form-fill.js
  node templates/data-extract.js

EOF
    exit 1
}

# Check if Node.js is installed
check_node() {
    if ! command -v node &> /dev/null; then
        error "Node.js is not installed. Please install Node.js 18+ first."
        exit 1
    fi
}

# Check if Playwright is installed
check_playwright() {
    if [ ! -d "$SCRIPT_DIR/node_modules/playwright" ]; then
        warning "Playwright not installed. Installing dependencies..."
        cd "$SCRIPT_DIR"
        npm install
        if [ $? -ne 0 ]; then
            error "Failed to install dependencies"
            exit 1
        fi
    fi
}

# Run automation task
run_task() {
    local task_type="$1"
    shift
    local args=("$@")
    
    local template_file=""
    case "$task_type" in
        shopping)
            template_file="$TEMPLATES_DIR/shopping.js"
            ;;
        booking)
            template_file="$TEMPLATES_DIR/booking.js"
            ;;
        form)
            template_file="$TEMPLATES_DIR/form-fill.js"
            ;;
        extract)
            template_file="$TEMPLATES_DIR/data-extract.js"
            ;;
        *)
            error "Unknown task type: $task_type"
            usage
            ;;
    esac
    
    if [ ! -f "$template_file" ]; then
        error "Template not found: $template_file"
        exit 1
    fi
    
    log "Running ${task_type} automation..."
    log "Template: $template_file"
    log "Arguments: ${args[*]}"
    
    # Run the template and capture output
    local output_file="$LOGS_DIR/wrapper-output-$(date +%s).log"
    local start_time=$(date +%s)
    
    if node "$template_file" "${args[@]}" 2>&1 | tee "$output_file"; then
        local end_time=$(date +%s)
        local duration=$((end_time - start_time))
        
        success "Automation completed in ${duration}s"
        log "Full output saved to: $output_file"
        
        # Extract JSON result from output
        local json_result=$(grep -E '^\{.*"success"' "$output_file" | tail -1)
        if [ -n "$json_result" ]; then
            echo ""
            log "Result:"
            echo "$json_result" | python3 -m json.tool 2>/dev/null || echo "$json_result"
        fi
        
        return 0
    else
        local end_time=$(date +%s)
        local duration=$((end_time - start_time))
        
        error "Automation failed after ${duration}s"
        error "Check logs: $output_file"
        
        return 1
    fi
}

# Main
main() {
    if [ $# -eq 0 ]; then
        usage
    fi
    
    local task_type="$1"
    shift
    
    if [ "$task_type" = "-h" ] || [ "$task_type" = "--help" ]; then
        usage
    fi
    
    check_node
    check_playwright
    
    log "Browser Automation Wrapper v1.0"
    log "Working directory: $SCRIPT_DIR"
    echo ""
    
    if run_task "$task_type" "$@"; then
        echo ""
        success "Task completed successfully!"
        exit 0
    else
        echo ""
        error "Task failed!"
        exit 1
    fi
}

main "$@"
