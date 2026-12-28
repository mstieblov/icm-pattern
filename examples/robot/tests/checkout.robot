*** Settings ***
Library           ../libraries/IcmRobotLibrary.py    platform=${PLATFORM}    viewport=${VIEWPORT}
Test Teardown     Teardown Icm

*** Variables ***
${PLATFORM}       web
${VIEWPORT}       desktop

*** Test Cases ***
Customer Can Complete Checkout
    Setup Intent     Authenticate     email=qa@example.com
    ${cart}=         Setup Intent     AddToCart        sku=SHOE-42    qty=1
    ${order}=        Target Intent    SubmitOrder      cart_id=${cart.cart_id}    card_token=tok_valid
    Verify Oracle    OrderConfirmed   ${order}

Expired Card Produces Typed Rejection
    Setup Intent     Authenticate     email=qa@example.com
    ${cart}=         Setup Intent     AddToCart        sku=SHOE-42    qty=1
    ${rej}=          Target Intent Expect Rejection    SubmitOrder    cart_id=${cart.cart_id}    card_token=tok_expired
    Verify Oracle    OrderRejected    ${rej}           expected_code=CARD_EXPIRED
